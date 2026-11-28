
from rest_framework import serializers
from .models import Book, Category, Rating


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name"]


class RatingSerializer(serializers.ModelSerializer):
    user = serializers.StringRelatedField(read_only=True)

    class Meta:
        model = Rating
        fields = ["id", "user", "book", "score", "review", "created_at"]
        read_only_fields = ["user", "book", "created_at"]


class BookListSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(
        source="category.name", read_only=True, allow_null=True
    )
    average_rating = serializers.SerializerMethodField()
    reviews_count = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()
    pdf_url = serializers.SerializerMethodField()
    has_digital_copy = serializers.SerializerMethodField()
    quantity = serializers.IntegerField(source="total_copies", required=False)
    available_quantity = serializers.IntegerField(source="available_copies", required=False)
    cover = serializers.ImageField(required=False, allow_null=True)
    pdf_file = serializers.FileField(required=False, allow_null=True)
    digital_resources = serializers.SerializerMethodField()

    class Meta:
        model = Book
        fields = [
            "id", "title", "author", "category", "category_name",
            "isbn", "publisher", "published_year", "description",
            "cover", "cover_image", "pdf_file", "pdf_url", "sample_text",
            "has_digital_copy", "total_copies", "available_copies",
            "quantity", "available_quantity", "access_type",
            "average_rating", "reviews_count", "digital_resources",
        ]

    def get_average_rating(self, obj):
        ratings = obj.ratings.all()
        if ratings.exists():
            return sum(r.score for r in ratings) / ratings.count()
        return None

    def get_reviews_count(self, obj):
        return obj.ratings.count()

    def get_cover_image(self, obj):
        if obj.cover:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.cover.url)
            return obj.cover.url
        return None

    def get_pdf_url(self, obj):
        if obj.pdf_file:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.pdf_file.url)
            return obj.pdf_file.url
        # Also check linked digital resource
        for dr in obj.digital_resources.all():
            if dr.file and dr.resource_type in ('ebook', 'pdf'):
                request = self.context.get("request")
                if request:
                    return request.build_absolute_uri(dr.file.url)
                return dr.file.url
        return None

    def get_has_digital_copy(self, obj):
        if bool(obj.pdf_file) or bool(obj.sample_text):
            return True
        return obj.digital_resources.filter(resource_type__in=['ebook', 'pdf']).exists()

    def get_digital_resources(self, obj):
        resources = []
        for dr in obj.digital_resources.all():
            resources.append({
                "id": dr.id,
                "title": dr.title,
                "resource_type": dr.resource_type,
                "url": dr.display_url,
            })
        return resources


class BookSerializer(BookListSerializer):
    class Meta(BookListSerializer.Meta):
        fields = BookListSerializer.Meta.fields + ["created_at"]
        read_only_fields = ["created_at"]

    def validate(self, data):
        # Support frontend aliases if passed
        if "quantity" in self.initial_data and "total_copies" not in data:
            data["total_copies"] = int(self.initial_data["quantity"])
        if "available_quantity" in self.initial_data and "available_copies" not in data:
            data["available_copies"] = int(self.initial_data["available_quantity"])

        total = data.get(
            "total_copies",
            getattr(self.instance, "total_copies", 1),
        )
        available = data.get(
            "available_copies",
            getattr(self.instance, "available_copies", 1),
        )

        if available > total:
            raise serializers.ValidationError(
                "Available copies cannot exceed total copies."
            )
        return data
