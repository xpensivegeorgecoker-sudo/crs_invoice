export default function StatusPill({
  state,
  financeStatus,
}: {
  state: string;
  financeStatus?: string | null;
}) {
  if (financeStatus === "paid") return <span className="pill pill-paid">Paid</span>;
  if (financeStatus === "approved") return <span className="pill pill-appr">Approved</span>;
  if (financeStatus === "pending_payment") return <span className="pill pill-pend">Pending payment</span>;

  switch (state) {
    case "draft":
      return <span className="pill pill-draft">Draft</span>;
    case "returned":
      return <span className="pill pill-ret">Returned</span>;
    case "routed":
      return <span className="pill pill-flight">With Finance</span>;
    default:
      return <span className="pill pill-flight">In approval</span>;
  }
}
