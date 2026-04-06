import { createContext, useContext, useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { getPublicOrgInfo } from "../api/publicApi";

const PublicOrgContext = createContext(null);

export function PublicOrgProvider({ children }) {
  const { orgSlug } = useParams();
  const [org, setOrg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!orgSlug) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    getPublicOrgInfo(orgSlug)
      .then((r) => setOrg(r.data))
      .catch(() => setError("Organization not found"))
      .finally(() => setLoading(false));
  }, [orgSlug]);

  return (
    <PublicOrgContext.Provider value={{ orgSlug, org, loading, error }}>
      {children}
    </PublicOrgContext.Provider>
  );
}

export default function usePublicOrg() {
  const ctx = useContext(PublicOrgContext);
  if (!ctx) throw new Error("usePublicOrg must be used within PublicOrgProvider");
  return ctx;
}
