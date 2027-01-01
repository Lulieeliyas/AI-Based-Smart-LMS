# backend/apps/digital_resources/views.py

import os
import re
import mimetypes


from django.db.models import F, Q
from django.http import FileResponse, HttpResponse, HttpResponseRedirect, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated, AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser

from .models import Category, DigitalResource
from .serializers import (
    CategorySerializer,
    DigitalResourceSerializer,
    DigitalResourceListSerializer,
)
from apps.notifications.services import NotificationService


def is_digital_officer(user):
    if not user or not user.is_authenticated:
        return False

    if getattr(user, "is_superuser", False):
        return True

    role = str(getattr(user, "role", "")).lower().replace("-", "_").replace(" ", "_")

    allowed_roles = {
        "admin",
        "administrator",
        "digital_officer",
        "digital_library_officer",
    }

    return role in allowed_roles


class IsDigitalOfficer(BasePermission):
    message = "You do not have permission to manage digital resources."

    def has_permission(self, request, view):
        return is_digital_officer(request.user)


def _check_resource_access(request, resource):
    """
    Returns None if access is allowed, otherwise a DRF Response to return.
    """
    if is_digital_officer(request.user):
        return None

    if resource.quality_status != "verified":
        return Response(
            {"error": "Resource is pending review."},
            status=status.HTTP_403_FORBIDDEN,
        )

    if resource.access_level == "public":
        return None

    if not request.user or not request.user.is_authenticated:
        return Response(
            {"error": "Authentication required"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    role = str(getattr(request.user, "role", "")).lower()
    if role == "guest":
        return Response(
            {"error": "Private resources are restricted to registered members only."},
            status=status.HTTP_403_FORBIDDEN,
        )

    # All registered (non-guest) authenticated users can access non-public verified resources.
    return None


class DigitalResourceListCreateView(generics.ListCreateAPIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "GET":
            return DigitalResourceListSerializer
        return DigitalResourceSerializer

    def get_queryset(self):
        user = self.request.user
        queryset = DigitalResource.objects.select_related(
            "category", "book", "uploaded_by", "verified_by"
        ).all()

        is_officer = is_digital_officer(user)

        if not is_officer:
            user_role = str(getattr(user, "role", "")).lower() if user and user.is_authenticated else ""
            if not user or not user.is_authenticated or user_role == "guest":
                queryset = queryset.filter(
                    access_level="public", quality_status="verified"
                )
            else:
                queryset = queryset.filter(quality_status="verified")

        params = self.request.query_params
        search = params.get("search", "").strip()
        category = params.get("category")
        resource_type = params.get("resource_type")
        quality_status = params.get("quality_status") or params.get("status")
        source_type = params.get("source_type")

        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(description__icontains=search)
                | Q(keywords__icontains=search)
                | Q(category__name__icontains=search)
            )

        if category and category != "all":
            if category.isdigit():
                queryset = queryset.filter(category_id=int(category))
            else:
                queryset = queryset.filter(category__name__iexact=category)

        if resource_type and resource_type != "all":
            queryset = queryset.filter(resource_type=resource_type)

        if quality_status and is_officer:
            queryset = queryset.filter(quality_status=quality_status)

        if source_type and source_type != "all":
            queryset = queryset.filter(source_type=source_type)

        return queryset

    def perform_create(self, serializer):
        user = self.request.user
        is_officer = is_digital_officer(user)
        initial_status = "verified" if is_officer else "pending"

        resource = serializer.save(
            uploaded_by=user,
            quality_status=initial_status,
            verified_by=user if is_officer else None,
            verified_at=timezone.now() if is_officer else None,
        )

        NotificationService.notify_digital_officers_resource_event(
            resource=resource,
            event='added',
        )
        if resource.quality_status == "verified":
            NotificationService.notify_members_digital_resource_available(resource)


class DigitalResourceDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = DigitalResource.objects.select_related(
        "category", "book", "uploaded_by", "verified_by"
    )
    serializer_class = DigitalResourceSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ("PUT", "PATCH", "DELETE"):
            return [IsAuthenticated(), IsDigitalOfficer()]
        return [AllowAny()]

    def perform_update(self, serializer):
        previous_status = getattr(self.get_object(), "quality_status", None)
        resource = serializer.save()

        NotificationService.notify_digital_officers_resource_event(
            resource=resource,
            event='updated',
        )
        if previous_status != "verified" and resource.quality_status == "verified":
            NotificationService.notify_members_digital_resource_available(resource)

    def perform_destroy(self, instance):
        NotificationService.notify_digital_officers_resource_event(
            resource=instance,
            event='deleted',
        )
        instance.delete()

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        if not is_digital_officer(request.user):
            if instance.quality_status != "verified":
                return Response(
                    {"detail": "This resource is pending review."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        serializer = self.get_serializer(instance)
        return Response(serializer.data)


class DigitalResourceServeView(APIView):
    """
    Streams file inline (view in browser) with proper content-type.
    Adds CORS / frame headers so PDFs render in iframes and pop-outs.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk):
        resource = get_object_or_404(DigitalResource, pk=pk)

        denied = _check_resource_access(request, resource)
        if denied is not None:
            return denied

        # External resource -> redirect
        if resource.source_type in ["youtube", "external"]:
            if resource.external_url:
                return HttpResponseRedirect(resource.external_url)
            return Response(
                {"error": "No external URL available."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not resource.file:
            if resource.thumbnail:
                return FileResponse(
                    resource.thumbnail.open("rb"), content_type="image/jpeg"
                )
            return Response(
                {"error": "No file attached to this resource."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Increment view count
        DigitalResource.objects.filter(pk=resource.pk).update(
            views_count=F("views_count") + 1
        )

        filename = resource.file.name
        content_type, _ = mimetypes.guess_type(filename)
        base_name = os.path.basename(filename)

        lower_name = filename.lower()
        if lower_name.endswith(".pdf"):
            content_type = "application/pdf"
        elif lower_name.endswith(".mp4"):
            content_type = "video/mp4"
        elif lower_name.endswith(".webm"):
            content_type = "video/webm"
        elif lower_name.endswith(".mov"):
            content_type = "video/quicktime"
        elif lower_name.endswith(".mp3"):
            content_type = "audio/mpeg"
        elif lower_name.endswith(".wav"):
            content_type = "audio/wav"
        elif lower_name.endswith(".m4a"):
            content_type = "audio/mp4"
        elif lower_name.endswith(".ogg"):
            content_type = "audio/ogg" if resource.resource_type == "audio" else "video/ogg"
        elif lower_name.endswith((".jpg", ".jpeg")):
            content_type = "image/jpeg"
        elif lower_name.endswith(".png"):
            content_type = "image/png"
        elif lower_name.endswith(".txt"):
            content_type = "text/plain; charset=utf-8"

        if not content_type:
            content_type = "application/octet-stream"

        response = _build_range_media_response(
            request=request,
            file_field=resource.file,
            content_type=content_type,
            base_name=base_name,
        )

        # Allow embedding / cross-origin rendering of the inline stream
        response["Access-Control-Allow-Origin"] = "*"
        response["Access-Control-Expose-Headers"] = "Content-Range, Accept-Ranges, Content-Length"
        response["X-Frame-Options"] = "SAMEORIGIN"
        response["Content-Security-Policy"] = (
            "frame-ancestors 'self' "
            "http://localhost:5173 http://localhost:3000 http://127.0.0.1:5173 http://127.0.0.1:3000"
        )
        return response


def _build_range_media_response(request, file_field, content_type, base_name):
    """Serve media with HTTP 206 Partial Content support for seeking on all platforms."""
    file_size = file_field.size
    range_header = (request.META.get("HTTP_RANGE") or "").strip()

    if range_header:
        match = re.match(r"^bytes=(\d*)-(\d*)$", range_header)
        if match:
            start_str, end_str = match.groups()
            if start_str == "" and end_str == "":
                resp = HttpResponse(status=416)
                resp["Content-Range"] = f"bytes */{file_size}"
                return resp

            if start_str == "":
                suffix_len = int(end_str)
                start = max(file_size - suffix_len, 0)
                end = file_size - 1
            else:
                start = int(start_str)
                end = int(end_str) if end_str else file_size - 1

            end = min(end, file_size - 1)
            if start > end or start >= file_size:
                resp = HttpResponse(status=416)
                resp["Content-Range"] = f"bytes */{file_size}"
                return resp

            length = end - start + 1

            def file_iterator(chunk_size=65536):
                with file_field.open("rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(chunk_size, remaining))
                        if not chunk:
                            break
                        remaining -= len(chunk)
                        yield chunk

            response = StreamingHttpResponse(
                file_iterator(),
                status=206,
                content_type=content_type,
            )
            response["Content-Range"] = f"bytes {start}-{end}/{file_size}"
            response["Content-Length"] = str(length)
            response["Accept-Ranges"] = "bytes"
            response["Content-Disposition"] = f'inline; filename="{base_name}"'
            return response

    response = FileResponse(file_field.open("rb"), content_type=content_type)
    response["Accept-Ranges"] = "bytes"
    response["Content-Length"] = str(file_size)
    response["Content-Disposition"] = f'inline; filename="{base_name}"'
    return response


class DigitalResourceDownloadView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        resource = get_object_or_404(DigitalResource, pk=pk)

        denied = _check_resource_access(request, resource)
        if denied is not None:
            return denied

        if resource.source_type == "file" and resource.file:
            filename = os.path.basename(resource.file.name)

            DigitalResource.objects.filter(pk=resource.pk).update(
                downloads_count=F("downloads_count") + 1
            )

            response = FileResponse(
                resource.file.open("rb"),
                as_attachment=True,
                filename=filename or "digital-resource",
            )
            response["Access-Control-Allow-Origin"] = "*"
            return response

        if resource.external_url:
            return Response({
                "url": resource.external_url,
                "message": "This resource is hosted externally.",
            })

        return Response(
            {"error": "No file or external URL is available."},
            status=status.HTTP_404_NOT_FOUND,
        )


class DigitalResourceVerifyView(APIView):
    permission_classes = [IsAuthenticated, IsDigitalOfficer]

    def post(self, request, pk):
        resource = get_object_or_404(DigitalResource, pk=pk)
        previous_status = resource.quality_status

        action = request.data.get("action")
        quality_status = request.data.get("quality_status") or request.data.get(
            "status"
        )

        if action in ("verify", "approve"):
            quality_status = "verified"
        elif action == "reject":
            quality_status = "rejected"

        if quality_status not in ("pending", "verified", "rejected", "archived"):
            return Response(
                {
                    "error": (
                        "Invalid quality_status. Choose pending, verified, "
                        "rejected, or archived."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource.quality_status = quality_status

        if quality_status == "verified":
            resource.verified_by = request.user
            resource.verified_at = timezone.now()
        elif quality_status in ("pending", "rejected", "archived"):
            resource.verified_by = None
            resource.verified_at = None

        notes = request.data.get("quality_notes") or request.data.get("notes")
        if notes is not None:
            resource.quality_notes = notes

        resource.save()
        NotificationService.notify_digital_officers_resource_event(
            resource=resource,
            event='status',
        )
        if previous_status != "verified" and resource.quality_status == "verified":
            NotificationService.notify_members_digital_resource_available(resource)

        return Response({
            "message": f"Resource status updated to {quality_status}.",
            "resource": DigitalResourceSerializer(
                resource, context={"request": request}
            ).data,
        })


class DigitalResourcePublishView(APIView):
    permission_classes = [IsAuthenticated, IsDigitalOfficer]

    def post(self, request, pk):
        resource = get_object_or_404(DigitalResource, pk=pk)
        previous_status = resource.quality_status
        publish = request.data.get("is_published", True)

        if isinstance(publish, str):
            publish = publish.lower() in ("true", "1", "yes")

        if publish:
            resource.quality_status = "verified"
            resource.verified_by = request.user
            resource.verified_at = timezone.now()
            message = "Resource verified and made available."
        else:
            resource.quality_status = "pending"
            resource.verified_by = None
            resource.verified_at = None
            message = "Resource returned to pending review."

        resource.save()
        NotificationService.notify_digital_officers_resource_event(
            resource=resource,
            event='status',
        )
        if previous_status != "verified" and resource.quality_status == "verified":
            NotificationService.notify_members_digital_resource_available(resource)

        return Response({
            "message": message,
            "quality_status": resource.quality_status,
        })


class CategoryListCreateView(generics.ListCreateAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), IsDigitalOfficer()]
        return [AllowAny()]


class CategoryDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    def get_permissions(self):
        if self.request.method in ("PUT", "PATCH", "DELETE"):
            return [IsAuthenticated(), IsDigitalOfficer()]
        return [AllowAny()]


class DigitalResourceStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        resources = DigitalResource.objects.all()

        return Response({
            "total_resources": resources.count(),
            "pending_resources": resources.filter(quality_status="pending").count(),
            "verified_resources": resources.filter(quality_status="verified").count(),
            "rejected_resources": resources.filter(quality_status="rejected").count(),
            "archived_resources": resources.filter(quality_status="archived").count(),
            "total_categories": Category.objects.count(),
            "electronic_devices_count": resources.filter(
                Q(resource_type="electronic_device")
                | Q(category__name__icontains="electronic")
            ).count(),
            "total_downloads": sum(
                resources.values_list("downloads_count", flat=True)
            ),
            "total_views": sum(resources.values_list("views_count", flat=True)),
        })
