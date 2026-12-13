import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms", description: "The rules for using Drops." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="12 December 2026">
      <p>
        Drops is a student project built for the HACKSTAGE hackathon (Bucharest, 12–13 December 2026). By using it you agree to
        these terms and to our <Link href="/privacy">Privacy Policy</Link>.
      </p>
      <h2>Your account</h2>
      <ul>
        <li>You must be 16 or older. Keep your password to yourself; you are responsible for what is posted from your account.</li>
        <li>Guest accounts are real accounts with a random username; secure one with an email to keep it.</li>
      </ul>
      <h2>What you post</h2>
      <ul>
        <li>You keep authorship of everything you create. Each Drop shows its own rules and terms before you take part, including the exact credit line.</li>
        <li>If your entry wins, the Drop&apos;s owner receives the licence described in that Drop&apos;s terms, only for the winning entry, and must credit you as shown.</li>
        <li>Post only your own work. No hate, harassment, sexual content, insults to real people or words copied from songs. Text is checked before it is published, and we may hold or remove content that breaks these rules.</li>
        <li>Entries made with the writing assistant are tagged &ldquo;AI-assisted&rdquo;.</li>
      </ul>
      <h2>Demo content</h2>
      <p>
        Content marked &ldquo;Demo data&rdquo; or &ldquo;demo concept&rdquo; was created to show how Drops works. Drops featuring real
        artists are demo concepts used with the organisers&apos; permission; they do not mean a real release has happened.
      </p>
      <h2>No warranty</h2>
      <p>Drops is a prototype offered as is, without guarantees of availability. It may change or go offline after the event.</p>
      <h2>Contact</h2>
      <p>
        Questions: <a href="https://github.com/danielbutnar/drops/issues" rel="noopener noreferrer">the project&apos;s public issue tracker</a>.
      </p>
    </LegalPage>
  );
}
