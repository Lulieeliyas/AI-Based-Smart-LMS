from django import forms
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.forms import UserChangeForm, UserCreationForm
from apps.rbac.models import Role as RbacRole, UserRole as RbacUserRole
from .models import User


def _dynamic_role_choices():
    choices = list(User.ROLE_CHOICES)
    seen = {slug for slug, _ in choices}
    try:
        for r in RbacRole.objects.filter(is_active=True).order_by('-is_system', 'name'):
            if r.slug not in seen:
                choices.append((r.slug, f'{r.name} ({r.category})'))
                seen.add(r.slug)
    except Exception:
        pass
    return choices


class CustomUserChangeForm(UserChangeForm):
    role = forms.ChoiceField(choices=User.ROLE_CHOICES)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['role'].choices = _dynamic_role_choices()


class CustomUserCreationForm(UserCreationForm):
    role = forms.ChoiceField(choices=User.ROLE_CHOICES, initial='student')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['role'].choices = _dynamic_role_choices()


class RbacUserRoleInline(admin.TabularInline):
    model = RbacUserRole
    fk_name = 'user'
    extra = 1
    fields = ('role', 'is_primary', 'is_active', 'expires_at')


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    form = CustomUserChangeForm
    add_form = CustomUserCreationForm
    inlines = [RbacUserRoleInline]
    list_display = ('username', 'email', 'role', 'department', 'is_active', 'is_staff')
    list_filter = ('role', 'is_active', 'is_staff')
    fieldsets = UserAdmin.fieldsets + (
        ('Additional Info', {'fields': ('role', 'phone', 'profile_picture', 'department')}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ('Additional Info', {'fields': ('role', 'phone', 'department')}),
    )

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if obj.role:
            try:
                rbac_role = RbacRole.objects.filter(slug=obj.role, is_active=True).first()
                if rbac_role:
                    RbacUserRole.objects.filter(user=obj).update(is_primary=False)
                    RbacUserRole.objects.update_or_create(
                        user=obj,
                        role=rbac_role,
                        defaults={
                            'is_primary': True,
                            'is_active': True,
                            'assigned_by': request.user,
                        },
                    )
            except Exception:
                pass
