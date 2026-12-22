import { Check, Eye, EyeOff, ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { loadMeta } from '../data/files'
import { Blocked, checkTopdeck, relayUrl, setTopdeck, useTopdeck } from '../data/topdeck'
import { useAsync } from '../ui/hooks'
import { useToast } from '../ui/kit'

const REPO = 'https://github.com/martinminotti/magicandian'
const DEPLOY = `https://deploy.workers.cloudflare.com/?url=${REPO}/tree/main/relay`

export function ApiKeys() {
  const saved = useTopdeck()
  const toast = useToast()
  const meta = useAsync(loadMeta, [])
  const [key, setKey] = useState(saved.key)
  const [relay, setRelay] = useState(saved.relay)
  const [show, setShow] = useState(false)
  const [bridge, setBridge] = useState(!!saved.relay)
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})
  useEffect(() => (setKey(saved.key), setRelay(saved.relay)), [saved])
  const dirty = key.trim() !== saved.key || relay.trim() !== saved.relay

  const save = async () => {
    const next = { key: key.trim(), relay: relay.trim() ? relayUrl(relay) : '' }
    if (relay.trim() && !next.relay) return setState({ error: 'L’indirizzo del ponte deve iniziare con https://' })
    setState({ busy: true })
    try {
      await checkTopdeck(next)
      await setTopdeck(next)
      setState({})
      toast('Chiave verificata e salvata')
    } catch (e) {
      if (e instanceof Blocked) setBridge(true)
      setState({ error: (e as Error).message })
    }
  }
  return (
    <section className="stack" id="chiavi">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="ct" style={{ margin: 0 }}>Chiavi API</h2>
        {saved.key && !dirty && <span className="tag ok"><Check size={13} strokeWidth={3} /> Attiva</span>}
      </div>
      <p className="muted small">La chiave di TopDeck.gg accende i mazzi vincenti nella sezione Commander. È gratuita e resta su questo dispositivo: non finisce nei backup.</p>
      {meta.data?.winningDecks && <p className="note">I mazzi vincenti arrivano già con l'aggiornamento di ogni notte: qui non serve altro.</p>}
      <form className="panel stack" onSubmit={(e) => (e.preventDefault(), void save())}>
        <label className="field">
          Chiave TopDeck.gg
          <span style={{ position: 'relative', display: 'block' }}>
            <input
              type={show ? 'text' : 'password'} name="topdeck-api-key" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true"
              placeholder="Incolla qui la chiave" value={key} style={{ paddingRight: '3rem' }} onChange={(e) => (setKey(e.target.value), setState({}))}
            />
            <button type="button" aria-label={show ? 'Nascondi la chiave' : 'Mostra la chiave'} aria-pressed={show} onClick={() => setShow(!show)} style={{ position: 'absolute', right: 0, top: 0, width: '2.75rem', height: '2.75rem', display: 'grid', placeItems: 'center', color: 'var(--ink-2)' }}>
              {show ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </span>
        </label>
        {bridge && (
          <>
            <label className="field">
              Indirizzo del ponte
              <input type="text" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://magicandian-relay.….workers.dev" value={relay} onChange={(e) => (setRelay(e.target.value), setState({}))} />
            </label>
            <p className="small muted">TopDeck blocca le richieste dirette dai siti. Il ponte è un piccolo servizio gratuito, tuo, che le inoltra: si crea su Cloudflare in un paio di minuti, poi copi qui l'indirizzo. Usa solo un ponte tuo, perché la chiave ci passa attraverso.</p>
          </>
        )}
        {state.error && <p className="small" role="alert" style={{ color: 'var(--down)', fontWeight: 560 }}>{state.error}</p>}
        <div className="row">
          {(saved.key || saved.relay) && <button type="button" className="btn danger" onClick={async () => { const old = saved; await setTopdeck({ key: '', relay: '' }); setState({}); toast('Chiave rimossa', () => void setTopdeck(old)) }}>Rimuovi</button>}
          <button className="btn primary grow" disabled={!key.trim() || state.busy || (!dirty && !state.error)}>{state.busy ? 'Verifico…' : 'Verifica e salva'}</button>
        </div>
      </form>
      <div className="list">
        <a className="item" href="https://topdeck.gg/developers" target="_blank" rel="noreferrer"><ExternalLink size={20} /><span className="grow t">Crea la chiave su TopDeck.gg</span></a>
        {bridge ? (
          <a className="item" href={DEPLOY} target="_blank" rel="noreferrer"><ExternalLink size={20} /><span className="grow t">Crea il ponte su Cloudflare</span></a>
        ) : (
          <button className="item" onClick={() => setBridge(true)}><span className="grow t">Ho un ponte</span><span className="muted" aria-hidden>›</span></button>
        )}
        <a className="item" href={`${REPO}/settings/secrets/actions/new`} target="_blank" rel="noreferrer">
          <ExternalLink size={20} />
          <span className="grow"><span className="t">Oppure salvala nel repository</span><span className="small muted" style={{ display: 'block' }}>Nome TOPDECK_API_KEY. Niente ponte e sei mesi di tornei, aggiornati ogni notte per tutti i tuoi dispositivi</span></span>
        </a>
      </div>
    </section>
  )
}
