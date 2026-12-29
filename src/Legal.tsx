import { CONF } from './config'
import { Sheet } from './ui'
const contact = () =>
  CONF.contactEmail ? (
    <>
      {CONF.contactName || 'The team'},{' '}
      <a className="link" href={`mailto:${CONF.contactEmail}`}>
        {CONF.contactEmail}
      </a>
    </>
  ) : (
    <>Contact details haven't been added yet.</>
  )
/** Plain-language draft. A lawyer should read this before a public launch. */
export function Legal({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Rules and privacy" onClose={onClose}>
      <div className="legal">
        <h3>House rules</h3>
        <ul>
          <li>You must be 18 or older.</li>
          <li>No nudity or sexual content.</li>
          <li>No threats, hate, pestering or scams.</li>
          <li>Be yourself, and only film people who said yes.</li>
          <li>Breaking these can remove your scene or your account.</li>
        </ul>
        <h3>What we keep</h3>
        <ul>
          <li>Your email, first name, date of birth, gender, who you want to meet and your city.</li>
          <li>Your scenes, both the clear and the blurred copy.</li>
          <li>Your replies, matches, blocks and reports.</li>
          <li>Your chats, but only in encrypted form.</li>
        </ul>
        <p>
          We use this to run your account, choose your daily scenes and keep people safe. We don't sell it or show ads.
          It's stored with Supabase, our hosting provider.
        </p>
        <h3>Who sees what</h3>
        <ul>
          <li>Others see your first name, age, city and scenes. They never see your date of birth or email.</li>
          <li>
            With "Reveal on match", others see a blurred copy. Your face opens to people you match with, and to someone
            you reply to, so they can decide.
          </li>
          <li>
            Scenes go up without being checked first. If one is reported, a reviewer can watch it, including the clear
            copy.
          </li>
          <li>Anyone can film their own screen. Don't share what you'd hate to see passed on.</li>
        </ul>
        <h3>Chats</h3>
        <p>
          Messages after a match are end-to-end encrypted, so we can't read them. We can still see who chatted and when.
          First replies are not encrypted, because we screen them for contact details and abuse. If you report a chat,
          you choose whether to send us its messages.
        </p>
        <h3>Your choices</h3>
        <p>
          You can pause, delete a scene or delete your whole account under You. Deleting your account removes your
          profile, scenes, replies and chats straight away. Reports about safety are kept without your name.
        </p>
        <h3>Complaints</h3>
        <p>
          Reports of nudity, impersonation or someone under 18 hide the scene at once and go to a reviewer. For anything
          else, or to withdraw your consent, write to: {contact()}
        </p>
      </div>
    </Sheet>
  )
}
