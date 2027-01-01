import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Payment history", robots: { index: false, follow: false } };

export default async function BillingHistoryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: orders, error } = await supabase
    .from("payment_orders")
    .select("id,product_code,amount_minor,currency,credits,status,created_at,paid_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return <main className="dashboard">
    <Link className="secondary" href="/dashboard">← Back to workspace</Link>
    <div className="eyebrow" style={{marginTop:28}}>Account billing</div>
    <h1>Payment history</h1>
    <section className="panel">
      {error ? <p className="notice">Could not load payment history. Please try again later.</p> : orders?.length ? orders.map(order => <div className="sheet-row" key={order.id}>
        <div>
          <strong>{order.product_code.toUpperCase()} · {order.credits.toLocaleString("en-US")} credits</strong>
          <div className="muted">{new Date(order.created_at).toLocaleString("en-US")} · {order.id.slice(0,8)}</div>
        </div>
        <div style={{textAlign:"right"}}>
          <strong>{new Intl.NumberFormat("en-US",{style:"currency",currency:order.currency}).format(order.amount_minor/100)}</strong>
          <div className="muted">{order.status}</div>
        </div>
      </div>) : <p className="muted">No payment orders yet.</p>}
    </section>
    <p className="notice">Payment status is updated from verified Waffo Pancake notifications. If a payment is pending, allow a short time for the notification to arrive.</p>
  </main>;
}
