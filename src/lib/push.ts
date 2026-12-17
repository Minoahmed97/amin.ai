import webpush, { type PushSubscription } from "web-push";
import { neon } from "@neondatabase/serverless";

type PushSubscriptionRecord = {
  endpoint_hash: string;
  subscription: PushSubscription;
};

export async function notifyTaskCompletion(jobId: string, title: string, body: string) {
  "use step";
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const databaseUrl = process.env.DATABASE_URL;
  if (!publicKey || !privateKey || !subject || !databaseUrl) return;

  const sql = neon(databaseUrl);
  const rows = await sql`select endpoint_hash, subscription from push_subscriptions`;
  webpush.setVapidDetails(subject, publicKey, privateKey);

  for (const row of rows as unknown as PushSubscriptionRecord[]) {
    try {
      await webpush.sendNotification(row.subscription, JSON.stringify({
        title,
        body,
        url: "/",
        tag: "amin-job-" + jobId,
      }));
    } catch (error) {
      const statusCode = typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode: unknown }).statusCode)
        : 0;
      if (statusCode === 404 || statusCode === 410) {
        await sql`delete from push_subscriptions where endpoint_hash = ${row.endpoint_hash}`;
      }
    }
  }
}
