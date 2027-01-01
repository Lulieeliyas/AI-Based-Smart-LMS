from rest_framework import serializers
from .models import Book, Category, Rating, LibrarySection, LibraryShelf
from .services.shelving import resolve_shelf_for_book
from .services.watermark import validate_pdf_upload


class CategorySerializer(serializers.ModelSerializer):
    shelf_number = serializers.CharField(source='shelf.shelf_number', read_only=True, allow_null=True)
    shelf_label = serializers.CharField(source='shelf.label', read_only=True, allow_null=True)
    section_id = serializers.IntegerField(source='shelf.section_id', read_only=True, allow_null=True)
    section_name = serializers.CharField(source='shelf.section.name', read_only=True, allow_null=True)

    class Meta:
        model = Category
        fields = [
            'id', 'name', 'description', 'shelf',
            'shelf_number', 'shelf_label', 'section_id', 'section_name'
        ]


class LibraryShelfSerializer(serializers.ModelSerializer):
    book_count = serializers.IntegerField(source='books.count', read_only=True)
    section_name = serializers.CharField(source='section.name', read_only=True)
    section_code = serializers.CharField(source='section.code', read_only=True)
    categories = serializers.SerializerMethodField()

    class Meta:
        model = LibraryShelf
        fields = [
            'id', 'section', 'section_name', 'section_code',
            'shelf_number', 'label', 'book_count', 'categories'
        ]

    def get_categories(self, obj):
        return [
            {'id': c.id, 'name': c.name}
            for c in obj.categories.all()
        ]


class LibrarySectionSerializer(serializers.ModelSerializer):
    shelf_count = serializers.IntegerField(source='shelves.count', read_only=True)
    book_count = serializers.SerializerMethodField()

    class Meta:
        model = LibrarySection
        fields = ['id', 'name', 'code', 'description', 'shelf_count', 'book_count']

    def get_book_count(self, obj):
        return Book.objects.filter(shelf__section=obj).count()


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
    section_name = serializers.CharField(
        source="shelf.section.name", read_only=True, allow_null=True
    )
    shelf_number = serializers.CharField(
        source="shelf.shelf_number", read_only=True, allow_null=True
    )
    shelf_label = serializers.CharField(
        source="shelf.label", read_only=True, allow_null=True
    )
    average_rating = serializers.SerializerMethodField()
    reviews_count = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()
    pdf_url = serializers.SerializerMethodField()
    reader_pdf_url = serializers.SerializerMethodField()
    watermarked_pdf_url = serializers.SerializerMethodField()
    has_digital_copy = serializers.SerializerMethodField()
    quantity = serializers.IntegerField(source="total_copies", required=False)
    available_quantity = serializers.IntegerField(source="available_copies", required=False)
    cover = serializers.ImageField(required=False, allow_null=True)
    pdf_file = serializers.FileField(required=False, allow_null=True)
    digital_resources = serializers.SerializerMethodField()
    shelf_details = LibraryShelfSerializer(source="shelf", read_only=True)
    is_public = serializers.BooleanField(read_only=True)
    is_private = serializers.BooleanField(read_only=True)

    class Meta:
        model = Book
        fields = [
            "id", "title", "author", "category", "category_name",
            "isbn", "publisher", "published_year", "description",
            "cover", "cover_image", "pdf_file", "pdf_url", "reader_pdf_url",
            "watermarked_pdf", "watermarked_pdf_url", "is_watermarked",
            "pdf_page_count", "watermarked_at", "allow_download",
            "sample_text", "has_digital_copy",
            "total_copies", "available_copies", "quantity", "available_quantity",
            "access_type", "is_public", "is_private",
            "average_rating", "reviews_count", "digital_resources",
            "shelf", "shelf_details", "location",
            "section_name", "shelf_number", "shelf_label",
        ]

    def get_average_rating(self, obj):
        ratings = list(obj.ratings.all())
        if ratings:
            return sum(r.score for r in ratings) / len(ratings)
        return None

    def get_reviews_count(self, obj):
        return len(obj.ratings.all())

    def get_cover_image(self, obj):
        if obj.cover:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.cover.url)
            return obj.cover.url
        return None

    def get_pdf_url(self, obj):
        # Prefer the official watermarked copy if ready
        file_target = obj.watermarked_pdf or obj.pdf_file
        if file_target:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(file_target.url)
            return file_target.url

        for dr in obj.digital_resources.all():
            if dr.file and dr.resource_type in ('ebook', 'pdf'):
                request = self.context.get("request")
                if request:
                    return request.build_absolute_uri(dr.file.url)
                return dr.file.url
        return None

    def get_watermarked_pdf_url(self, obj):
        if obj.watermarked_pdf:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.watermarked_pdf.url)
            return obj.watermarked_pdf.url
        return None

    def get_reader_pdf_url(self, obj):
        has_pdf = bool(obj.watermarked_pdf or obj.pdf_file)
        if not has_pdf:
            for dr in obj.digital_resources.all():
                if dr.file and dr.resource_type in ('ebook', 'pdf'):
                    has_pdf = True
                    break
        if not has_pdf:
            return None
        path = f"/api/books/books/{obj.id}/read-pdf/"
        request = self.context.get("request")
        if request:
            return request.build_absolute_uri(path)
        return path

    def get_has_digital_copy(self, obj):
        if bool(obj.watermarked_pdf) or bool(obj.pdf_file) or bool(obj.sample_text):
            return True
        return any(dr.resource_type in ('ebook', 'pdf') for dr in obj.digital_resources.all())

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
        read_only_fields = ["created_at", "is_watermarked", "pdf_page_count", "watermarked_at"]

    def validate_pdf_file(self, value):
        if value:
            try:
                validate_pdf_upload(value)
            except ValueError as exc:
                raise serializers.ValidationError(str(exc))
        return value

    def validate(self, data):
        if "quantity" in self.initial_data and "total_copies" not in data:
            data["total_copies"] = int(self.initial_data["quantity"])
        if "available_quantity" in self.initial_data and "available_copies" not in data:
            data["available_copies"] = int(self.initial_data["available_quantity"])

        total = data.get("total_copies", getattr(self.instance, "total_copies", 1))
        available = data.get("available_copies", getattr(self.instance, "available_copies", 1))

        if available > total:
            raise serializers.ValidationError(
                "Available copies cannot exceed total copies."
            )

        # Automatic shelf suggestion/assignment based on category if shelf not supplied
        shelf_provided = "shelf" in data and data["shelf"] is not None
        category = data.get("category", getattr(self.instance, "category", None))
        shelf = data.get("shelf", getattr(self.instance, "shelf", None))

        if not shelf_provided and category:
            # If creating, or category changed without explicit shelf, auto-resolve
            if self.instance is None or ("category" in data and data["category"] != self.instance.category):
                resolved = resolve_shelf_for_book(category)
                if resolved:
                    data["shelf"] = resolved
            elif not shelf:
                resolved = resolve_shelf_for_book(category)
                if resolved:
                    data["shelf"] = resolved
        elif shelf_provided and category:
            # Link category default if unlinked when librarian manually picks a shelf
            resolve_shelf_for_book(category, manual_shelf=data["shelf"], link_category_default=True)

        return data
