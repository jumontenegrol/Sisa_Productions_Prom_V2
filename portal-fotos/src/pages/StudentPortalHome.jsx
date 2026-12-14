import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import BrandLogo from '../components/BrandLogo'

export default function StudentPortalHome() {
  const { signOut } = useAuth()
  return <div className="portal-shell">
    <header className="portal-header"><Link className="brand student-brand" to="/estudiante" aria-label="Sisa Productions"><BrandLogo variant="header" /></Link><span className="header-status"><span className="status-dot" /> Portal del estudiante</span><button className="outline-button" onClick={signOut}>Cerrar sesión</button></header>
    <main className="portal-main student-real-main student-hub">
      <p className="overline">SISA PRODUCTIONS · PROMOCIÓN</p><h1>¿Qué deseas hacer?</h1><p className="welcome-copy">Consulta y descarga la colección de fotos que preparó el editor.</p>
      <div className="student-portal-options">
        <article className="student-portal-card unavailable"><span className="unavailable-ribbon">FUERA DE SERVICIO</span><span className="overline">VERSIÓN ANTIGUA</span><h2>Portal de selección</h2><p>La selección de fotos ya se realizó y este apartado está cerrado.</p><button className="outline-button" disabled>Ingresar</button></article>
        <article className="student-portal-card"><span className="overline">NUEVA VERSIÓN</span><h2>Descarga de fotos</h2><p>Amplía tus fotografías y descarga una por una o toda tu colección.</p><Link className="gold-button" to="/estudiante/descargas">Ver mis fotos</Link></article>
      </div>
    </main>
  </div>
}
