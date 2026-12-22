import { MotionConfig } from 'motion/react'
import { motion } from 'motion/react'
import { ChartCandlestick, LibraryBig, PackageOpen, Shapes, Swords } from 'lucide-react'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Link, Route, Router, Switch, useLocation } from 'wouter'
import { useHashLocation } from 'wouter/use-hash-location'
import { refreshPrices } from './data/collection'
import { pruneCache } from './data/db'
import { BinderScreen } from './screens/Binder'
import { Binders } from './screens/Binders'
import { Collection } from './screens/Collection'
import { Commander } from './screens/Commander'
import { Commanders } from './screens/Commanders'
import { DeckScreen } from './screens/Deck'
import { Opening } from './screens/Opening'
import { Prices } from './screens/Prices'
import { SettingsScreen } from './screens/Settings'
import './style.css'
import { CardSheetProvider } from './ui/cards'
import { spring, ToastProvider } from './ui/kit'

const TABS = [
  { to: '/', label: 'Collezione', icon: LibraryBig, match: /^\/(impostazioni)?$/ },
  { to: '/raccolte', label: 'Raccolte', icon: Shapes, match: /^\/(raccolte|set|mazzi)/ },
  { to: '/prezzi', label: 'Prezzi', icon: ChartCandlestick, match: /^\/prezzi/ },
  { to: '/apertura', label: 'Apertura', icon: PackageOpen, match: /^\/apertura/ },
  { to: '/commander', label: 'Commander', icon: Swords, match: /^\/commander/ },
]

const scroll = new Map<string, number>()
function App() {
  const [path] = useLocation()
  useEffect(() => {
    // Ogni schermata ricorda dove la si era lasciata.
    const y = scroll.get(path) ?? 0
    scrollTo(0, y)
    if (y) requestAnimationFrame(() => scrollTo(0, y))
    const save = () => scroll.set(path, scrollY)
    addEventListener('scroll', save, { passive: true })
    return () => removeEventListener('scroll', save)
  }, [path])
  return (
    <div className="app">
      <div className="edge" />
      <nav className="tabs" aria-label="Sezioni">
        <div className="brand"><img src="icon.svg" alt="" />Magicandian</div>
        {TABS.map((t) => {
          const on = t.match.test(path)
          return (
            <Link key={t.to} href={t.to} className="tab" aria-current={on ? 'page' : undefined}>
              {on && <motion.i layoutId="tab" className="thumb" transition={spring} />}
              <t.icon strokeWidth={on ? 2.3 : 1.9} aria-hidden />
              <span>{t.label}</span>
            </Link>
          )
        })}
      </nav>
      <main className="main">
        <Switch>
          <Route path="/" component={Collection} />
          <Route path="/raccolte" component={Binders} />
          <Route path="/raccolte/:id">{(p) => <BinderScreen key={p.id} id={p.id} />}</Route>
          <Route path="/set/:game/:set">{(p) => <BinderScreen key={p.set} game={p.game as 'mtg' | 'pkm'} set={decodeURIComponent(p.set)} />}</Route>
          <Route path="/mazzi/:id">{(p) => <DeckScreen key={p.id} id={p.id} />}</Route>
          <Route path="/prezzi" component={Prices} />
          <Route path="/apertura" component={Opening} />
          <Route path="/commander" component={Commanders} />
          <Route path="/commander/:name">{(p) => <Commander key={p.name} name={decodeURIComponent(p.name)} />}</Route>
          <Route path="/impostazioni" component={SettingsScreen} />
          <Route component={Collection} />
        </Switch>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Router hook={useHashLocation}>
        <ToastProvider>
          <CardSheetProvider>
            <App />
          </CardSheetProvider>
        </ToastProvider>
      </Router>
    </MotionConfig>
  </StrictMode>,
)

const wake = () => refreshPrices().catch(() => {})
setTimeout(wake, 800)
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake())
pruneCache().catch(() => {})
navigator.storage?.persist?.().catch(() => {})
