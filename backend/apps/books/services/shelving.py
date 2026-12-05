import re
from collections import Counter
from django.db import transaction
from apps.books.models import Book, Category, LibrarySection, LibraryShelf

STANDARD_SHELVING_BLUEPRINT = [
    {
        'code': 'Section A',
        'name': 'Programming',
        'description': 'Programming languages, software development, and database systems.',
        'shelves': [
            {
                'shelf_number': 'Shelf 1',
                'label': 'Programming Books',
                'categories': [
                    'Python Programming',
                    'Java Programming',
                    'C++ Programming',
                    'JavaScript Programming',
                    'Web Development',
                    'Other Programming Books',
                ],
            },
            {
                'shelf_number': 'Shelf 2',
                'label': 'Database Management',
                'categories': [
                    'MySQL',
                    'PostgreSQL',
                    'Database Design',
                    'Database Administration',
                ],
            },
        ],
    },
    {
        'code': 'Section B',
        'name': 'Computer Science',
        'description': 'Core computer science disciplines, AI, machine learning, and networking.',
        'shelves': [
            {
                'shelf_number': 'Shelf 1',
                'label': 'Artificial Intelligence',
                'categories': ['Artificial Intelligence'],
            },
            {
                'shelf_number': 'Shelf 2',
                'label': 'Machine Learning',
                'categories': ['Machine Learning'],
            },
            {
                'shelf_number': 'Shelf 3',
                'label': 'Computer Networks',
                'categories': ['Computer Networks'],
            },
        ],
    },
]

CATEGORY_SHELF_KEYWORDS = (
    ('python', ('programming books', 'programming')),
    ('java', ('programming books', 'programming')),
    ('c++', ('programming books', 'programming')),
    ('javascript', ('programming books', 'programming')),
    ('web', ('programming books', 'programming')),
    ('programming', ('programming books', 'programming')),
    ('mysql', ('database management', 'database')),
    ('postgres', ('database management', 'database')),
    ('database', ('database management', 'database')),
    ('artificial intelligence', ('artificial intelligence', 'ai')),
    ('machine learning', ('machine learning', 'ml')),
    ('network', ('computer networks', 'networks')),
)


def _tokenize(text):
    if not text:
        return set()
    return set(re.findall(r'[a-z0-9]+', str(text).lower()))


def suggest_shelf_for_category(category):
    """
    Given a Category instance, suggest the best-matching LibraryShelf:
    1. If the category explicitly has a shelf assigned, return it.
    2. Check books belonging to this category that already have a shelf; return the most common.
    3. Look for keyword patterns in CATEGORY_SHELF_KEYWORDS matching category name.
    4. Calculate token overlap between category name and shelf label / section name.
    """
    if not category:
        return None

    if getattr(category, 'shelf_id', None):
        return category.shelf

    existing_shelf_ids = list(
        Book.objects.filter(category=category, shelf__isnull=False)
        .values_list('shelf_id', flat=True)
    )
    if existing_shelf_ids:
        most_common_id, _ = Counter(existing_shelf_ids).most_common(1)[0]
        return LibraryShelf.objects.select_related('section').filter(id=most_common_id).first()

    cat_name = (category.name or '').strip().lower()
    cat_tokens = _tokenize(cat_name)

    shelves = list(LibraryShelf.objects.select_related('section').all())
    if not shelves:
        return None

    # Keyword mapping
    for kw, targets in CATEGORY_SHELF_KEYWORDS:
        if kw in cat_name:
            for shelf in shelves:
                haystack = f"{shelf.label} {shelf.section.name}".lower()
                if any(target in haystack for target in targets):
                    return shelf

    # Overlap scoring
    best_shelf = None
    best_score = 0
    for shelf in shelves:
        shelf_tokens = _tokenize(f"{shelf.label} {shelf.section.name}")
        overlap = len(cat_tokens & shelf_tokens)
        if overlap > best_score:
            best_score = overlap
            best_shelf = shelf

    return best_shelf if best_score > 0 else None


def resolve_shelf_for_book(category, manual_shelf=None, link_category_default=True):
    """
    Determine the appropriate shelf for a book.
    If manual_shelf is provided, use it and optionally link the category to it if unlinked.
    Otherwise, suggest the shelf based on the category.
    """
    if manual_shelf:
        if link_category_default and category and not category.shelf_id:
            category.shelf = manual_shelf
            category.save(update_fields=['shelf'])
        return manual_shelf

    if category:
        suggested = suggest_shelf_for_category(category)
        if suggested and not category.shelf_id:
            category.shelf = suggested
            category.save(update_fields=['shelf'])
        return suggested

    return None


@transaction.atomic
def seed_standard_shelving():
    """
    Populate standard sections, shelves, and categories from the blueprint.
    Ensures Section A (Programming: Shelf 1 Programming Books, Shelf 2 Database Management)
    and Section B (Computer Science: Shelf 1 AI, Shelf 2 ML, Shelf 3 Computer Networks)
    are created and properly linked.
    """
    created_sections = 0
    created_shelves = 0
    created_categories = 0
    linked_categories = 0

    for sec_spec in STANDARD_SHELVING_BLUEPRINT:
        section, s_created = LibrarySection.objects.get_or_create(
            name=f"{sec_spec['code']} – {sec_spec['name']}",
            defaults={
                'code': sec_spec['code'],
                'description': sec_spec['description'],
            }
        )
        if s_created:
            created_sections += 1
        elif not section.code:
            section.code = sec_spec['code']
            section.description = sec_spec['description']
            section.save(update_fields=['code', 'description'])

        for shelf_spec in sec_spec['shelves']:
            shelf, sh_created = LibraryShelf.objects.get_or_create(
                section=section,
                shelf_number=shelf_spec['shelf_number'],
                defaults={
                    'label': shelf_spec['label'],
                }
            )
            if sh_created:
                created_shelves += 1
            elif not shelf.label:
                shelf.label = shelf_spec['label']
                shelf.save(update_fields=['label'])

            for cat_name in shelf_spec.get('categories', []):
                category, c_created = Category.objects.get_or_create(
                    name=cat_name,
                    defaults={'shelf': shelf}
                )
                if c_created:
                    created_categories += 1
                    linked_categories += 1
                elif category.shelf_id != shelf.id:
                    category.shelf = shelf
                    category.save(update_fields=['shelf'])
                    linked_categories += 1

    return {
        'sections_created': created_sections,
        'shelves_created': created_shelves,
        'categories_created': created_categories,
        'categories_linked': linked_categories,
        'total_sections': LibrarySection.objects.count(),
        'total_shelves': LibraryShelf.objects.count(),
        'total_categories': Category.objects.count(),
    }
