import type { ShopOrder } from "./orders/types";

export async function notifyOrderUpdate(order: ShopOrder, message: string) {
  const tasks: Promise<unknown>[] = [];
  const operationsWebhook = process.env.SHOP_OPERATIONS_WEBHOOK_URL;

  if (operationsWebhook) {
    tasks.push(
      fetch(operationsWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          status: order.status,
          paymentStatus: order.paymentStatus,
          message,
        }),
      }),
    );
  }

  if (
    order.customer.email &&
    process.env.RESEND_API_KEY &&
    process.env.RESEND_FROM_EMAIL
  ) {
    tasks.push(
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL,
          to: [order.customer.email],
          subject: `Send247 Store order ${order.id}`,
          text: `${message}\n\nOrder: ${order.id}\nStatus: ${order.status}`,
        }),
      }),
    );
  }

  await Promise.allSettled(tasks);
}
