import { useEffect, useState } from "react";
import { listMatches } from "../api/matches";

export default function useMatch(matchId) {
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listMatches()
      .then((rows) => {
        const found = rows.find((m) => m.id === matchId);
        setMatch(found || null);
      })
      .finally(() => setLoading(false));
  }, [matchId]);

  return { match, loading };
}
