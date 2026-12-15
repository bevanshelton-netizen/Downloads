export default function SubscribeButton({ label }: { planCode: string; label: string }) {
  return (
    <button
      className="primary"
      type="button"
      disabled
      aria-describedby="kora-membership-payment-status"
      title="iKhokha recurring membership checkout is not yet verified"
    >
      {label} — iKhokha checkout opening soon
    </button>
  );
}
