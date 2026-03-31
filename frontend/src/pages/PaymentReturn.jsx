import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { CheckCircle, XCircle, Clock, Loader2, FileText } from "lucide-react";
import { verifyPayment } from "../api/organization";
import { PageContainer, SectionCard } from "../components/ui";

const STATUS_UI = {
  verifying: {
    icon: Loader2,
    title: "Verifying Payment…",
    description: "Please wait while we confirm your payment with Khalti.",
    color: "text-blue-600",
    bg: "bg-blue-100 dark:bg-blue-900/30",
    spin: true,
  },
  success: {
    icon: CheckCircle,
    title: "Payment Successful!",
    description: "Your Premium subscription has been activated.",
    color: "text-green-600",
    bg: "bg-green-100 dark:bg-green-900/30",
    spin: false,
  },
  pending: {
    icon: Clock,
    title: "Payment Pending",
    description: "Your payment is still being processed. Please check back later.",
    color: "text-amber-600",
    bg: "bg-amber-100 dark:bg-amber-900/30",
    spin: false,
  },
  failed: {
    icon: XCircle,
    title: "Payment Failed",
    description: "The payment could not be completed. Please try again.",
    color: "text-red-600",
    bg: "bg-red-100 dark:bg-red-900/30",
    spin: false,
  },
  canceled: {
    icon: XCircle,
    title: "Payment Canceled",
    description: "You canceled the payment. No charges were made.",
    color: "text-slate-600",
    bg: "bg-slate-100 dark:bg-slate-700",
    spin: false,
  },
  error: {
    icon: XCircle,
    title: "Verification Error",
    description: "Something went wrong while verifying your payment.",
    color: "text-red-600",
    bg: "bg-red-100 dark:bg-red-900/30",
    spin: false,
  },
};

export default function PaymentReturn() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [phase, setPhase] = useState("verifying");
  const [details, setDetails] = useState(null);

  const pidx = searchParams.get("pidx") || "";
  const khaltiStatus = searchParams.get("status") || "";

  useEffect(() => {
    if (!pidx) {
      setPhase("error");
      setDetails({ message: "No payment reference found." });
      return;
    }

    // If Khalti already tells us it was canceled in the URL
    if (khaltiStatus === "User canceled") {
      setPhase("canceled");
      return;
    }

    let canceled = false;
    (async () => {
      try {
        const { data } = await verifyPayment(pidx);
        if (canceled) return;

        const paymentStatus = data.payment_status || "";
        if (paymentStatus === "Completed") {
          setPhase("success");
          setDetails(data);
        } else if (paymentStatus === "Pending" || paymentStatus === "Initiated") {
          setPhase("pending");
          setDetails(data);
        } else if (paymentStatus === "User canceled") {
          setPhase("canceled");
        } else {
          setPhase("failed");
          setDetails(data);
        }
      } catch (err) {
        if (canceled) return;
        setPhase("error");
        setDetails({ message: err?.response?.data?.detail || "Verification failed." });
      }
    })();

    return () => { canceled = true; };
  }, [pidx, khaltiStatus]);

  const ui = STATUS_UI[phase];
  const Icon = ui.icon;

  return (
    <PageContainer className="flex items-center justify-center min-h-[60vh]">
      <SectionCard className="max-w-md w-full text-center space-y-5 py-10 px-8">
        <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${ui.bg}`}>
          <Icon size={32} className={`${ui.color} ${ui.spin ? "animate-spin" : ""}`} />
        </div>

        <h2 className={`text-xl font-bold ${ui.color}`}>{ui.title}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{ui.description}</p>

        {details?.message && phase === "error" && (
          <p className="text-xs text-red-500">{details.message}</p>
        )}

        {phase === "success" && details?.subscription && (
          <div className="rounded-xl border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 p-4 text-left text-sm space-y-1">
            <p className="text-slate-700 dark:text-slate-300">
              <span className="font-medium">Plan:</span> {details.subscription.plan_name}
            </p>
            <p className="text-slate-700 dark:text-slate-300">
              <span className="font-medium">Status:</span>{" "}
              <span className="capitalize">{details.subscription.status}</span>
            </p>
            {details.subscription.expires_at && (
              <p className="text-slate-700 dark:text-slate-300">
                <span className="font-medium">Expires:</span>{" "}
                {new Date(details.subscription.expires_at).toLocaleDateString()}
              </p>
            )}
            {details.invoice_number && (
              <p className="text-slate-700 dark:text-slate-300 flex items-center gap-1">
                <FileText size={14} className="text-green-600" />
                <span className="font-medium">Invoice:</span> {details.invoice_number}
              </p>
            )}
          </div>
        )}

        <div className="flex justify-center gap-3 pt-2">
          <button
            onClick={() => navigate("/app/subscription")}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Go to Subscription
          </button>
          <button
            onClick={() => navigate("/app/dashboard")}
            className="rounded-xl border border-slate-300 dark:border-slate-600 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Dashboard
          </button>
        </div>
      </SectionCard>
    </PageContainer>
  );
}
