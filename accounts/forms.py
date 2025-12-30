from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User

from .models import Organisation


class OrganisationSignupForm(UserCreationForm):
    organisation_name = forms.CharField(max_length=255)
    email = forms.EmailField()

    class Meta:
        model = User
        fields = ("username", "email", "organisation_name", "password1", "password2")

    def clean_organisation_name(self):
        name = self.cleaned_data["organisation_name"].strip()
        if Organisation.objects.filter(name__iexact=name).exists():
            raise forms.ValidationError("Organisation name already exists.")
        return name
