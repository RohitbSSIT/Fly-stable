import { Cookie, Database, Eye, FileText, Mail, Share2, UserCheck } from 'lucide-react';
import PolicyPage, { type PolicySection } from '../components/common/PolicyPage';
import { CONTACT_EMAIL } from '../lib/contact';

const sections: PolicySection[] = [
  {
    id: 'collection',
    title: 'What we collect',
    icon: Eye,
    body: (
      <>
        <ul>
          <li>
            <strong>Account:</strong> your name, email address and phone number, and your password, which is stored only as a one-way
            (Argon2) hash. If you sign in with Google or Apple, we also store that provider's account ID and the email it shares with us.
          </li>
          <li>
            <strong>Profile (optional):</strong> date of birth, gender, city, state, country and aviation goal, if you add them.
          </li>
          <li>
            <strong>Learning activity:</strong> the modules you open and complete, your practice answers, and your mock exam attempts,
            answers and scores.
          </li>
          <li>
            <strong>Purchases:</strong> the plans and sessions you order, amounts and payment status, and the order and payment
            references from Razorpay. Card, UPI and bank details are entered with Razorpay and are not stored by Fly Stable.
          </li>
          <li>
            <strong>Rentals:</strong> rental dates, your shipping address and the identity documents you upload (ID proof, address proof,
            pilot licence or other).
          </li>
          <li>
            <strong>Mentorship:</strong> the sessions you book and their meeting links.
          </li>
          <li>
            <strong>Sign-in sessions:</strong> the IP address and browser/device description of each signed-in session, so sessions can
            be reviewed and revoked.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'usage',
    title: 'How we use it',
    icon: FileText,
    body: (
      <ul>
        <li>To run your account: verify your email and phone with one-time codes, sign you in and keep you signed in.</li>
        <li>To provide the courses, practice, mock exams and progress analytics in your account.</li>
        <li>To take payments, grant what you bought, and process refunds.</li>
        <li>To review rental requests and ship and track rented equipment.</li>
        <li>
          To email you about your account: verification codes, payment receipts and refunds, rental status changes and confirmed
          mentorship sessions.
        </li>
        <li>To protect the service, for example by limiting repeated sign-in attempts.</li>
      </ul>
    ),
  },
  {
    id: 'sharing',
    title: 'Service providers',
    icon: Share2,
    body: (
      <>
        <p>Personal data is processed by these providers as part of running Fly Stable:</p>
        <ul>
          <li>
            <strong>Amazon Web Services:</strong> hosts the database and stores identity documents.
          </li>
          <li>
            <strong>Vercel:</strong> serves the website.
          </li>
          <li>
            <strong>Razorpay:</strong> processes payments and refunds.
          </li>
          <li>
            <strong>Google (Gmail):</strong> delivers emails. <strong>Twilio:</strong> delivers SMS verification codes.
          </li>
          <li>
            <strong>Google and Apple:</strong> only if you choose to sign in with them.
          </li>
        </ul>
        <p>Fly Stable administrators can see account, order, rental and booking details, and the identity documents attached to rental requests.</p>
      </>
    ),
  },
  {
    id: 'storage',
    title: 'Storage and retention',
    icon: Database,
    body: (
      <>
        <p>
          Data is kept for as long as your account exists. Identity documents are stored in a private storage bucket, encrypted at rest,
          and are opened only through short-lived links issued to you or to an administrator. See the{' '}
          <a href="/security" className="font-bold text-fly-blue hover:underline">
            Security page
          </a>{' '}
          for how data is protected.
        </p>
        <p>Detailed retention periods for closed accounts and old rental documents have not been set yet. Until they are, you can ask us to delete your data (see below).</p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and browser storage',
    icon: Cookie,
    body: (
      <>
        <p>Fly Stable does not use advertising or third-party analytics trackers. The site stores:</p>
        <ul>
          <li>
            <strong>A session cookie</strong> (<code>fs_refresh</code>) that keeps you signed in. Page scripts cannot read it, and it is sent
            only to the sign-in service.
          </li>
          <li>
            <strong>Local preferences</strong> in your browser: that you are signed in, your acknowledgement of the activity notice, and
            text-to-speech settings for study notes.
          </li>
        </ul>
        <p>Google or Apple may set their own cookies when you use their sign-in buttons.</p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your choices',
    icon: UserCheck,
    body: (
      <ul>
        <li>View and edit your profile, and change your password, from My Profile.</li>
        <li>Signing out ends the session on that device; changing or resetting your password signs out every device.</li>
        <li>
          To get a copy of your data, correct it, or delete your account, email{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-fly-blue hover:underline">
            {CONTACT_EMAIL}
          </a>
          .
        </li>
      </ul>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    icon: Mail,
    body: (
      <p>
        Questions about this page or your data:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-fly-blue hover:underline">
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    ),
  },
];

export default function PrivacyPolicy() {
  return (
    <PolicyPage
      eyebrow="Privacy"
      title="Privacy at Fly Stable"
      updated="27 October 2026"
      intro={<p>What personal data the Fly Stable platform collects, why, who processes it, and the choices you have.</p>}
      sections={sections}
    />
  );
}
