import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy · Drops", description: "How Drops handles your data." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="12 December 2026">
      <p>
        Drops is a social app where fans co-create with artists and brands. It is a student project built for the HACKSTAGE
        hackathon (Bucharest, 12–13 December 2026). This policy explains what we collect, why, and the choices you have.
      </p>
      <h2>Who is responsible</h2>
      <p>
        The data controller is Daniel Butnar, a student in Bucharest, Romania. Contact us through{" "}
        <a href="https://github.com/danielbutnar/drops/issues" rel="noopener noreferrer">the project&apos;s public issue tracker</a>{" "}
        and we will reply there or privately.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>Account: email address, a hashed password (or your Google account&apos;s email, name and picture if you sign in with Google), your username and the profile details you choose to add (name, bio, city, interests).</li>
        <li>What you do and post: entries, remixes, comments, likes, votes, follows, shares and Drops you open.</li>
        <li>Guest accounts: a random username so you can take part without an email; you can secure it later or let it lapse.</li>
        <li>
          We don&apos;t email you to confirm your address yet: the mail service behind sign-in sends only a few emails an
          hour, too few for every sign-up during the event. So an email on Drops is not proof that it belongs to the person
          using it, and we never send it to anyone else.
        </li>
        <li>Technical: the cookies needed to keep you signed in. We use no advertising or tracking cookies and no third-party analytics.</li>
      </ul>
      <h2>Why we use it</h2>
      <ul>
        <li>To run the service you ask for: your account, posting, voting, crediting winners and sending you notifications (performance of a contract).</li>
        <li>To keep it safe: checking text for abuse before it is published (legitimate interest).</li>
        <li>To show Drop owners how their Drop did, only as aggregates (totals, cities, time curves) with at least 10 people per group; owners never see who voted for what (legitimate interest).</li>
      </ul>
      <p>
        Owners see anonymous aggregate counts about their own Drops, never who voted. Any breakdown by city, country or
        audience counts a group only when it has at least 10 people; smaller groups fold into &ldquo;Other&rdquo;. Location
        breakdowns use only the city and country of people who agreed to share them (the insights setting at sign-up and
        in Settings). &ldquo;Your top contributors&rdquo; ranks fans only by what is already public on their profiles: entries,
        remixes, wins and the votes those entries received. The &ldquo;Worth releasing?&rdquo; read sends only a Drop&apos;s
        totals to Anthropic (Claude), never a name, a handle or a single vote.
      </p>
      <h2>Who processes it for us</h2>
      <ul>
        <li>Supabase (database and sign-in), stored in the EU (Frankfurt, Germany).</li>
        <li>Vercel (hosting), serving from the EU (Frankfurt).</li>
        <li>Anthropic (Claude), for writing suggestions and content checks. We send only the text being checked or improved, with usernames, emails and links removed, and it is not used to train models.</li>
        <li>Google, only if you choose &ldquo;Continue with Google&rdquo;: we receive your email, name and profile picture.</li>
      </ul>
      <p>We do not sell your data or share it for advertising.</p>
      <h2>How long we keep it</h2>
      <p>
        Drops is a demo built for the event. Accounts and content are kept while the demo runs and deleted after it ends, or
        earlier when you ask. Content that won a Drop stays credited to you for as long as the demo is online.
      </p>
      <h2>Your rights</h2>
      <p>
        Under the GDPR you can access, correct, export or delete your data, and object to or restrict how we use it. In
        the app, Settings lets you delete your account (your profile and everything you made, at once), turn insights
        sharing off, and change your email or password. For anything else, ask through the contact above. You can also complain to the Romanian data protection authority (ANSPDCP,{" "}
        <a href="https://www.dataprotection.ro" rel="noopener noreferrer">dataprotection.ro</a>).
      </p>
      <h2>Age</h2>
      <p>Drops is for people aged 16 or older.</p>
      <h2>Changes</h2>
      <p>If this policy changes, we update the date at the top of this page.</p>
    </LegalPage>
  );
}
