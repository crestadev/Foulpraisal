import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import useAccess from "./useAccess";

/**
 * Hook for subscription feature gating.
 *
 * Returns:
 *  - isPremium: boolean
 *  - isOrgAdmin: boolean
 *  - canUse(featureCodename): checks planFeatures
 *  - gate(featureName, callback): if premium → runs callback; else opens modal
 *  - gateModal: { open, featureName, close() } — pass to <SubscriptionGateModal />
 */
export default function useSubscriptionGate() {
  const { isPremium, isOrgAdmin, isSystemOwner, hasPlanFeature } = useAccess();
  const navigate = useNavigate();
  const [modal, setModal] = useState({ open: false, featureName: "" });

  const canUse = useCallback(
    (feature) => isSystemOwner || hasPlanFeature(feature),
    [isSystemOwner, hasPlanFeature],
  );

  /**
   * Gate an action behind a subscription check.
   * If the user can use the feature, the callback runs.
   * Otherwise, opens the subscription warning modal.
   */
  const gate = useCallback(
    (featureName, callback) => {
      if (isPremium || isSystemOwner) {
        callback?.();
        return;
      }
      setModal({ open: true, featureName });
    },
    [isPremium, isSystemOwner],
  );

  const closeModal = useCallback(() => setModal({ open: false, featureName: "" }), []);

  const confirmModal = useCallback(() => {
    setModal({ open: false, featureName: "" });
    if (isOrgAdmin) {
      navigate("/app/subscription");
    }
  }, [isOrgAdmin, navigate]);

  return {
    isPremium: isPremium || isSystemOwner,
    isOrgAdmin,
    canUse,
    gate,
    gateModal: {
      open: modal.open,
      featureName: modal.featureName,
      close: closeModal,
      confirm: confirmModal,
      isOrgAdmin,
    },
  };
}
