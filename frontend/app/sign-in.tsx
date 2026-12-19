import {useEffect, useState, type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import PairingField, {pairingFromLocation, storePairing} from './pairing-field';

export default function SignIn({auth, pairing = false, onBack}: {auth: SupabaseClient['auth']; pairing?: boolean; onBack?: () => void}) {
  const [pairCode, setPairCode] = useState('');
  useEffect(() => {
    if (pairing) setPairCode(pairingFromLocation());
  }, [pairing]);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage('');

    try {
      if (sentTo) {
        const {error} = await auth.verifyOtp({email: sentTo, token: code.trim(), type: 'email'});
        if (error) setMessage(error.message);
      } else {
        const address = email.trim();
        const {error} = await auth.signInWithOtp({
          email: address,
          options: {shouldCreateUser: false, emailRedirectTo: window.location.origin},
        });
        if (error) {
          setMessage(error.message);
        } else {
          setSentTo(address);
        }
      }
    } catch {
      setMessage('Could not reach the sign-in service. Try again.');
    } finally {
      setPending(false);
    }
  }

  function changeEmail() {
    setSentTo('');
    setCode('');
    setMessage('');
  }

  return (
    <main className="login">
      <div className="loginPanel">
        <div className="wordmark">AFC <span>intelligence</span></div>
        <h1>Access your unit</h1>
        <p>{sentTo ? <>Open the sign-in link sent to <strong>{sentTo}</strong> or enter the code from the email.</> : 'Sign in with your authorized email.'}</p>
        {pairing && !sentTo && <PairingField value={pairCode} onChange={value => {
          setPairCode(value);
          storePairing(value);
        }} disabled={pending}/>}
        <form onSubmit={submit}>
          {sentTo ? (
            <label>
              Code
              <input name="code" autoComplete="one-time-code" inputMode="numeric" required
                value={code} onChange={event => setCode(event.target.value)} disabled={pending}/>
            </label>
          ) : (
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required
                value={email} onChange={event => setEmail(event.target.value)} disabled={pending}/>
            </label>
          )}
          <button type="submit" disabled={pending}>
            {pending ? 'Please wait…' : sentTo ? 'Verify code' : 'Email me a sign-in link or code'}
          </button>
        </form>
        {sentTo && (
          <p><button type="button" onClick={changeEmail} disabled={pending}>Use another email</button></p>
        )}
        {message && <p role="alert">{message}</p>}
        {onBack && <button className="machine-logout" type="button" onClick={onBack} disabled={pending}>Use a machine code</button>}
      </div>
    </main>
  );
}
