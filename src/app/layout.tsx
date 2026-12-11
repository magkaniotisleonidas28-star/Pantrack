import type { Metadata } from 'next';
import { headers } from 'next/headers';
import '@fontsource-variable/inter';
import './globals.css';
import { EARLY_BACK_SCRIPT } from '@/lib/workspace-address';
import { policyNonce } from '@/lib/security-headers';
import FormViewport from './form-viewport';

export const metadata: Metadata = {
  title: 'Pantrack | Purchasing workspace',
  description:
    'Prepare café orders across suppliers, manage products, and track purchasing history.',
  referrer: 'no-referrer',
  other: {
    'codex-preview': 'development',
  },
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = policyNonce((await headers()).get('content-security-policy'));
  return (
    <html lang="en">
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: EARLY_BACK_SCRIPT }}
        />
      </head>
      <body className="antialiased">
        <FormViewport />
        {children}
      </body>
    </html>
  );
}
