import AuthForm from '../auth-form';
import AuthShell from '../auth-shell';

// The emailed links land here. The link's type is read on the server so the page says the
// same thing before and after it starts in the browser (an Owner PIN reset or an email check).
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { type } = await searchParams;
  return (
    <AuthShell>
      <AuthForm mode="callback" pinReset={type === 'pin'} />
    </AuthShell>
  );
}
