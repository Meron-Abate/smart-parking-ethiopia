import { requireSignedIn } from "@/modules/auth/current-user";
import { inbox } from "@/modules/notifications/service";
import { InboxList } from "@/components/notifications/inbox-list";
import { PageHeader } from "@/components/ui/misc";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const user = await requireSignedIn();
  const data = await inbox(user.id);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Notifications" description="What happened with your bookings, your car parks and your account." />
      <InboxList initial={data.items} unread={data.unread} nextBefore={data.nextBefore} />
    </div>
  );
}
