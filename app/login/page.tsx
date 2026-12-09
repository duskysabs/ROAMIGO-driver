import DriverPageHeader from "@/components/DriverPageHeader";
import DriverShell from "@/components/DriverShell";
import LoginForm from "@/components/LoginForm";
import Card from "@/components/ui/card";

export default function Login() {
  return (
    <DriverShell>
      <Card padding="none" className="overflow-hidden">
        <DriverPageHeader
          title="Sign in to ROAMIGO Driver"
          description="Use the driver account assigned to you by Planet J."
          appearance="sign-in"
        />
        <div className="space-y-4 p-4 sm:p-6">
          <LoginForm />
          <div className="space-y-1 border-t border-border pt-3">
            <h2 className="text-sm font-bold">Need help signing in?</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">Contact your dispatcher for account access or a password reset.</p>
          </div>
        </div>
      </Card>
    </DriverShell>
  );
}
