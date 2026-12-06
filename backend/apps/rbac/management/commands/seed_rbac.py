from django.core.management.base import BaseCommand

from apps.rbac.services import seed_rbac_defaults


class Command(BaseCommand):
    help = 'Seed built-in RBAC modules, features, permissions, and system roles.'

    def handle(self, *args, **options):
        seed_rbac_defaults()
        self.stdout.write(self.style.SUCCESS('RBAC defaults seeded successfully.'))
