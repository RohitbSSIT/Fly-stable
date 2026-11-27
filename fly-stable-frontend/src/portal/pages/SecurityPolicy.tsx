import { CreditCard, FileLock, KeyRound, Mail, ScrollText, Server, UserCog } from 'lucide-react';
import PolicyPage, { type PolicySection } from '../components/common/PolicyPage';
import { CONTACT_EMAIL } from '../lib/contact';

const sections: PolicySection[] = [
  {
    id: 'infrastructure',
    title: 'Hosting and data storage',
    icon: Server,
    body: (
      <>
        <p>
          Fly Stable runs on Amazon Web Services. Account, learning and order data is stored in Amazon RDS for PostgreSQL, and the
          application connects to it over TLS. In production the site and its API run over HTTPS, and the sign-in cookie is only
          ever sent over HTTPS.
        </p>
        <p>
          Identity documents uploaded for rentals are stored in a private Amazon S3 bucket with server-side (AES-256) encryption. They
          are never publicly readable: each download uses a link that expires after a few minutes and is issued only to the document's
          owner or an administrator.
        </p>
      </>
    ),
  },
  {
    id: 'credentials',
    title: 'Passwords, codes and sessions',
    icon: KeyRound,
    body: (
      <ul>
        <li>Passwords are stored only as Argon2 hashes.</li>
        <li>
          New accounts verify both the email address and the phone number with six-digit one-time codes. Codes are stored as hashes,
          expire after a few minutes and allow a limited number of attempts.
        </li>
        <li>
          After sign-in, the browser holds a short-lived access token (30 minutes) in memory and a sign-in session in a cookie that page
          scripts cannot read. Sessions last up to 7 days and are renewed on use; reusing an old session token ends every session of
          the account.
        </li>
        <li>Changing or resetting a password signs the account out everywhere.</li>
        <li>Google and Apple sign-in tokens are checked against the provider's published keys before they are accepted.</li>
      </ul>
    ),
  },
  {
    id: 'access',
    title: 'Access control',
    icon: UserCog,
    body: (
      <ul>
        <li>Every request is checked on the server: students can only see and change their own records, and administration needs an administrator account.</li>
        <li>Paid content is unlocked on the server according to your plan or purchase, not in the browser.</li>
        <li>Deactivated accounts are signed out and cannot sign in.</li>
        <li>
          Repeated attempts are limited: five failed sign-ins lock that account and address for 15 minutes, and code requests,
          sign-ups and uploads have hourly limits.
        </li>
      </ul>
    ),
  },
  {
    id: 'payments',
    title: 'Payments',
    icon: CreditCard,
    body: (
      <p>
        Payments are made in Razorpay's checkout; card, UPI and bank details go to Razorpay, not to Fly Stable. Prices are set on the
        server, and a payment counts only after its Razorpay signature is verified. Payment notifications from Razorpay are accepted
        only with a valid signature, and each is processed once.
      </p>
    ),
  },
  {
    id: 'documents',
    title: 'Uploaded files',
    icon: FileLock,
    body: (
      <p>
        Identity documents must be PDF, JPEG or PNG files within the size limit, and their content is checked to match the file type
        before they are stored under a random name.
      </p>
    ),
  },
  {
    id: 'logging',
    title: 'Logging',
    icon: ScrollText,
    body: (
      <p>
        Each request is logged with a request ID, the page address without its query string, the result and the time taken.
        Passwords, codes, tokens and request contents are not logged. When something goes wrong, the error message shows a reference
        that lets the team find the matching log entry.
      </p>
    ),
  },
  {
    id: 'report',
    title: 'Reporting a security issue',
    icon: Mail,
    body: (
      <p>
        If you believe you have found a security problem, email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-fly-blue hover:underline">
          {CONTACT_EMAIL}
        </a>{' '}
        with the details and steps to reproduce it. Please do not access other people's data or disrupt the service while testing.
      </p>
    ),
  },
];

export default function SecurityPolicy() {
  return (
    <PolicyPage
      eyebrow="Security"
      title="How Fly Stable protects your data"
      updated="27 October 2026"
      intro={<p>The safeguards built into the Fly Stable platform: where data is stored, how accounts and payments are protected, and how to report a problem.</p>}
      sections={sections}
    />
  );
}
