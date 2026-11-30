const publicKey = import.meta.env.VITE_RAZORPAY_KEY_ID;
export const razorpayEnabled = import.meta.env.VITE_ENABLE_RAZORPAY === "true" && publicKey?.startsWith("rzp_live_") === true;
export const razorpayTestEnabled = !razorpayEnabled && publicKey?.startsWith("rzp_test_") === true;
export const razorpayPayoutsEnabled = razorpayEnabled && import.meta.env.VITE_ENABLE_RAZORPAY_PAYOUTS === "true";
export const razorpayUnavailableMessage = "Online funding is currently unavailable. Contact Dotfluence for payment arrangements.";

type Checkout = new (options: Record<string, unknown>) => { open: () => void };
let checkoutScript: Promise<Checkout> | undefined;

export function loadRazorpayCheckout(): Promise<Checkout> {
  if (!razorpayEnabled && !razorpayTestEnabled) return Promise.reject(new Error(razorpayUnavailableMessage));
  const checkoutWindow = window as Window & { Razorpay?: Checkout };
  if (checkoutWindow.Razorpay) return Promise.resolve(checkoutWindow.Razorpay);
  if (!checkoutScript) {
    checkoutScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      const handleFailure = () => {
        checkoutScript = undefined;
        script.remove();
        reject(new Error("Razorpay checkout couldn’t load."));
      };
      script.onload = () => checkoutWindow.Razorpay ? resolve(checkoutWindow.Razorpay) : handleFailure();
      script.onerror = handleFailure;
      document.head.append(script);
    });
  }
  return checkoutScript;
}
