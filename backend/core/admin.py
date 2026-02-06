from django.contrib import admin
from .models import User, Organisation, OrganisationMember, Team, TeamMembership, Player, Match, MatchMedia, ProcessingJob
from .models import LiveSession, LiveEvent
from .models import StreamConfig, Incident, MatchResult

admin.site.register(User)
admin.site.register(Organisation)
admin.site.register(OrganisationMember)

admin.site.register(Team)
admin.site.register(TeamMembership)
admin.site.register(Player)

admin.site.register(Match)
admin.site.register(MatchMedia)
admin.site.register(ProcessingJob)

admin.site.register(LiveSession)
admin.site.register(LiveEvent)


admin.site.register(StreamConfig)
admin.site.register(Incident)
admin.site.register(MatchResult)
