import { ArrowLeft, Ban, Crown, ExternalLink, Layers, Plus, Trophy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { GAMES, type Game } from '../domain/types'
import { useSession } from '../ui/hooks'
import { Segmented } from '../ui/kit'
import { DeckEditor } from './Decks'

export function Back({ to }: { to: string }) {
  const [, go] = useLocation()
  return <button className="icon-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : go(to))}><ArrowLeft /></button>
}

interface Action {
  to: string
  icon: ReactNode
  title: string
  text: string
}
const ACTIONS: Record<Game, Action[]> = {
  mtg: [{ to: '/competitivo/commander', icon: <Crown />, title: 'Studia un Commander', text: 'Carte più giocate, mazzo medio e mazzi vincenti per bracket' }],
  ygo: [
    { to: '/competitivo/ygo/archetipi', icon: <Layers />, title: 'Archetipi per formato', text: 'Goat, Edison e gli altri: quali mazzi arrivano in fondo e con quali carte' },
    { to: '/competitivo/ygo/mazzi', icon: <Trophy />, title: 'Mazzi dei tornei', text: 'Liste complete già pronte, dai piazzamenti raccolti da Format Library' },
    { to: '/competitivo/ygo/banlist', icon: <Ban />, title: 'Banned list', text: 'Vietate, limitate e semi-limitate di ogni formato' },
  ],
  pkm: [],
}

export function Competitive() {
  const [game, setGame] = useSession<Game>('comp.game', 'mtg')
  const [deck, setDeck] = useState(false)
  return (
    <>
      <header className="head"><div className="grow"><h1>Competitivo</h1><p className="sub">Scegli il gioco, poi cosa vuoi fare</p></div></header>
      <Segmented label="Gioco" value={game} onChange={setGame} options={GAMES} />
      <div className="actions">
        {ACTIONS[game].map((a) => (
          <Link key={a.to} href={a.to} className="action">
            <span className="ico">{a.icon}</span>
            <span><b>{a.title}</b><span className="small muted">{a.text}</span></span>
          </Link>
        ))}
        <button className="action" onClick={() => setDeck(true)}>
          <span className="ico"><Plus /></span>
          <span><b>Costruisci un mazzo</b><span className="small muted">{game === 'ygo' ? 'Con la banned list del formato che scegli e le carte che hai' : 'Parti da zero o incolla una lista: vedi cosa hai e cosa manca'}</span></span>
        </button>
        {game === 'pkm' && (
          <a className="action" href="https://limitlesstcg.com/decks" target="_blank" rel="noreferrer">
            <span className="ico"><ExternalLink /></span>
            <span><b>Mazzi dei tornei su Limitless</b><span className="small muted">Fuori dall'app: copia una lista e incollala in un nuovo mazzo</span></span>
          </a>
        )}
      </div>
      <DeckEditor open={deck} onClose={() => setDeck(false)} start={game} />
    </>
  )
}
