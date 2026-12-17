import { whatsappLink } from "@erp-software/shared";

// Opens WhatsApp (app or web) with the message ready to send to this mobile number. Nothing is sent by the app.
export function openWhatsApp(mobile: string | null | undefined, text: string) {
  window.open(whatsappLink(mobile, text), "_blank", "noopener,noreferrer");
}
