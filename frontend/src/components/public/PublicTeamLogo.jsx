export default function PublicTeamLogo({ team, size = 24 }) {
  if (team?.logo_url)
    return (
      <img
        src={team.logo_url}
        alt=""
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <div
      className="flex items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.35,
        background: team?.color || "#3b82f6",
      }}
    >
      {(team?.short_name || team?.name || "?")[0]}
    </div>
  );
}
