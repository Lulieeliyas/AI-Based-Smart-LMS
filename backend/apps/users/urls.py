
from django.urls import path

from .views import (
    RegisterView,
    AuthorizedUserLookupView,
    LoginView,
    ProfileView,
    ChangePasswordView,
    UserListView,
    UserDetailView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
    EmailVerificationView,
    ResendVerificationView,
    UserActivityView,
    UserStatisticsView,
    LogoutView,
    GuestUpgradeView,
    VerifyOTPView,
    AuthorizedUserCSVUploadView,
    AuthorizedUserListCreateView,
    AuthorizedUserDetailView,
    AuthorizedUserCSVUploadHistoryView,
    AuthorizedUserCSVDownloadView,
)
from .librarian_views import (
    LibrarianRoleListCreateView,
    LibrarianRoleDetailView,
    LibrarianAssignmentListCreateView,
    LibrarianAssignmentDetailView,
    MyLibrarianPermissionsView,
    CreateSubLibrarianView,
)
from .external_dashboard_views import (
    AgendaItemDetailView,
    AgendaItemListCreateView,
    AssignableUsersView,
    DashboardTaskDetailView,
    DashboardTaskListCreateView,
    ExternalDashboardDetailView,
    ExternalDashboardListCreateView,
    ExternalDashboardMemberDetailView,
    ExternalDashboardMemberListCreateView,
    ExternalDashboardRoleDetailView,
    ExternalDashboardRoleListCreateView,
    MyExternalDashboardsView,
    SeatAllocationDetailView,
    SeatAllocationListCreateView,
)

app_name = "users"

urlpatterns = [
    # --------------------------------------------------
    # Authentication
    # --------------------------------------------------
    path(
        "auth/register/",
        RegisterView.as_view(),
        name="register",
    ),
    path(
        "auth/login/",
        LoginView.as_view(),
        name="login",
    ),
    path(
        "auth/logout/",
        LogoutView.as_view(),
        name="logout",
    ),

    # --------------------------------------------------
    # User profile and password
    # --------------------------------------------------
    path(
        "auth/profile/",
        ProfileView.as_view(),
        name="auth-profile",
    ),
    path(
        "profile/",
        ProfileView.as_view(),
        name="profile",
    ),
    path(
        "auth/change-password/",
        ChangePasswordView.as_view(),
        name="change-password",
    ),

    # --------------------------------------------------
    # Email and OTP verification
    # --------------------------------------------------
    path(
        "auth/verify-email/",
        EmailVerificationView.as_view(),
        name="verify-email-otp",
    ),
    path(
        "auth/verify-email/<uuid:token>/",
        EmailVerificationView.as_view(),
        name="verify-email-token",
    ),
    path(
        "auth/verify-otp/",
        VerifyOTPView.as_view(),
        name="verify-otp",
    ),
    path(
        "auth/resend-verification/",
        ResendVerificationView.as_view(),
        name="resend-verification",
    ),

    # --------------------------------------------------
    # Password reset
    # --------------------------------------------------
    path(
        "auth/password-reset/",
        PasswordResetRequestView.as_view(),
        name="password-reset",
    ),
    path(
        "auth/password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),

    # --------------------------------------------------
    # Guest account upgrade
    # --------------------------------------------------
    path(
        "auth/upgrade/",
        GuestUpgradeView.as_view(),
        name="guest-upgrade",
    ),

    # --------------------------------------------------
    # Registered user account management
    # --------------------------------------------------
    path(
        "users/",
        UserListView.as_view(),
        name="user-list",
    ),
    path(
        "users/statistics/",
        UserStatisticsView.as_view(),
        name="user-statistics",
    ),
    path(
        "users/<uuid:user_id>/activities/",
        UserActivityView.as_view(),
        name="user-activities",
    ),
    path(
        "users/<uuid:pk>/",
        UserDetailView.as_view(),
        name="user-detail",
    ),

    # --------------------------------------------------
    # Authorized-user lookup during registration
    # --------------------------------------------------
    path(
        "auth/authorized-user-lookup/",
        AuthorizedUserLookupView.as_view(),
        name="authorized-user-lookup",
    ),

    # --------------------------------------------------
    # Admin: authorized-user roster
    # --------------------------------------------------
    path(
        "admin/authorized-users/",
        AuthorizedUserListCreateView.as_view(),
        name="authorized-users-list-create",
    ),

    path(
        "admin/authorized-users/<int:pk>/",
        AuthorizedUserDetailView.as_view(),
        name="authorized-users-detail",
    ),

    path(
        "admin/authorized-users/upload-csv/",
        AuthorizedUserCSVUploadView.as_view(),
        name="authorized-users-upload-csv",
    ),

    # --------------------------------------------------
    # Admin: CSV upload history and original-file downloads
    # --------------------------------------------------
    path(
        "admin/authorized-users/csv-uploads/",
        AuthorizedUserCSVUploadHistoryView.as_view(),
        name="authorized-users-csv-upload-history",
    ),
    path(
        "admin/authorized-users/csv-uploads/<int:pk>/download/",
        AuthorizedUserCSVDownloadView.as_view(),
        name="authorized-users-csv-download",
    ),

    # --------------------------------------------------
    # Librarian Role & Responsibility Management
    # --------------------------------------------------
    path("librarian-roles/", LibrarianRoleListCreateView.as_view(), name="librarian-role-list-create"),
    path("librarian-roles/<int:pk>/", LibrarianRoleDetailView.as_view(), name="librarian-role-detail"),
    path("librarian-assignments/", LibrarianAssignmentListCreateView.as_view(), name="librarian-assignment-list-create"),
    path("librarian-assignments/<int:pk>/", LibrarianAssignmentDetailView.as_view(), name="librarian-assignment-detail"),
    path("my-librarian-permissions/", MyLibrarianPermissionsView.as_view(), name="my-librarian-permissions"),
    path("sub-librarians/", CreateSubLibrarianView.as_view(), name="create-sub-librarian"),

    # --------------------------------------------------
    # External Dashboards, Managers, Roles & User Restrictions
    # --------------------------------------------------
    path("my-external-dashboards/", MyExternalDashboardsView.as_view(), name="my-external-dashboards"),
    path("external-dashboards/", ExternalDashboardListCreateView.as_view(), name="external-dashboard-list-create"),
    path("external-dashboards/assignable-users/", AssignableUsersView.as_view(), name="external-dashboard-assignable-users"),
    path("external-dashboards/<str:identifier>/", ExternalDashboardDetailView.as_view(), name="external-dashboard-detail"),
    path("external-dashboards/<str:identifier>/roles/", ExternalDashboardRoleListCreateView.as_view(), name="external-dashboard-role-list-create"),
    path("external-dashboards/<str:identifier>/roles/<int:role_id>/", ExternalDashboardRoleDetailView.as_view(), name="external-dashboard-role-detail"),
    path("external-dashboards/<str:identifier>/members/", ExternalDashboardMemberListCreateView.as_view(), name="external-dashboard-member-list-create"),
    path("external-dashboards/<str:identifier>/members/<int:member_id>/", ExternalDashboardMemberDetailView.as_view(), name="external-dashboard-member-detail"),
    path("external-dashboards/<str:identifier>/agenda/", AgendaItemListCreateView.as_view(), name="external-dashboard-agenda-list-create"),
    path("external-dashboards/<str:identifier>/agenda/<int:item_id>/", AgendaItemDetailView.as_view(), name="external-dashboard-agenda-detail"),
    path("external-dashboards/<str:identifier>/seats/", SeatAllocationListCreateView.as_view(), name="external-dashboard-seat-list-create"),
    path("external-dashboards/<str:identifier>/seats/<int:seat_id>/", SeatAllocationDetailView.as_view(), name="external-dashboard-seat-detail"),
    path("external-dashboards/<str:identifier>/tasks/", DashboardTaskListCreateView.as_view(), name="external-dashboard-task-list-create"),
    path("external-dashboards/<str:identifier>/tasks/<int:task_id>/", DashboardTaskDetailView.as_view(), name="external-dashboard-task-detail"),
]
