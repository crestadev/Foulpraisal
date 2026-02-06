import { useEffect, useState } from "react";
import { listTeams } from "../api/teams";

export default function useTeamsMap() {
  const [map, setMap] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listTeams()
      .then((teams) => {
        const m = {};
        teams.forEach((t) => (m[t.id] = t.name));
        setMap(m);
      })
      .finally(() => setLoading(false));
  }, []);

  return { teamsMap: map, teamsLoading: loading };
}
