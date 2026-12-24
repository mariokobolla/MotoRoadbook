import { Component, type ErrorInfo, type ReactNode } from 'react'

export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MotoRoadbook konnte nicht angezeigt werden.', error, info)
  }

  render() {
    if (this.state.error) return <StartupError message={this.state.error} />
    return this.props.children
  }
}

export function StartupError({ message }: { message: string }) {
  return <main className="startup" role="alert"><h1>Dein Roadbook konnte nicht geöffnet werden.</h1><p>{message}</p><p>Bitte Browser-Speicherzugriff erlauben und die App erneut öffnen. Vorhandene Browserdaten nicht löschen, wenn sie noch nicht gesichert sind.</p><button className="button primary" onClick={() => location.reload()}>Erneut versuchen</button></main>
}
