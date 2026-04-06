from django.apps import AppConfig


class LiveModeConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.live_mode"
    verbose_name = "Live Mode"

    def ready(self):
        import apps.live_mode.signals  # noqa: F401
