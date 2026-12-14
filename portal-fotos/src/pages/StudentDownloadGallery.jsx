import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import BrandLogo from '../components/BrandLogo'

export default function StudentDownloadGallery() {
  const { signOut } = useAuth()
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error: queryError } = await supabase.from('student_download_photos')
        .select('id,ordinal,original_path,preview_path')
        .order('ordinal', { ascending: true })
      if (queryError) { if (active) setError('No pudimos cargar tu galería. Contacta al editor.'); setLoading(false); return }
      if (!data?.length) { if (active) setPhotos([]); setLoading(false); return }
      const { data: signed, error: signedError } = await supabase.storage.from('student-previews')
        .createSignedUrls(data.map((photo) => photo.preview_path), 1800)
      if (active) {
        if (signedError) setError('No pudimos abrir algunas vistas previas.')
        setPhotos(data.map((photo, index) => ({ ...photo, previewUrl: signed?.[index]?.signedUrl || '' })))
      }
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [])

  async function originalUrl(photo, download = false) {
    const filename = `Foto_${String(photo.ordinal).padStart(2, '0')}.${photo.original_path.split('.').pop() || 'jpg'}`
    const { data, error: urlError } = await supabase.storage.from('student-originals')
      .createSignedUrl(photo.original_path, 300, download ? { download: filename } : {})
    if (urlError || !data?.signedUrl) throw new Error('No pudimos preparar el archivo. Intenta de nuevo.')
    return data.signedUrl
  }

  async function downloadOne(photo) {
    setBusy(true); setError('')
    try { window.location.assign(await originalUrl(photo, true)) }
    catch (downloadError) { setError(downloadError.message) }
    finally { setBusy(false) }
  }

  async function downloadAll() {
    setBusy(true); setError(''); setProgress('Preparando descargas…')
    try {
      for (let index = 0; index < photos.length; index += 1) {
        setProgress(`Preparando foto ${index + 1} de ${photos.length}…`)
        const url = await originalUrl(photos[index], true)
        const response = await fetch(url)
        if (!response.ok) throw new Error(`No se pudo descargar la foto ${index + 1}.`)
        const blobUrl = URL.createObjectURL(await response.blob())
        const link = document.createElement('a')
        link.href = blobUrl
        link.download = `Foto_${String(photos[index].ordinal).padStart(2, '0')}.${photos[index].original_path.split('.').pop() || 'jpg'}`
        document.body.appendChild(link); link.click(); link.remove()
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30000)
        await new Promise((resolve) => window.setTimeout(resolve, 350))
      }
      setProgress('Se enviaron todas las fotos a descarga. Revisa la carpeta Descargas.')
    } catch (downloadError) { setError(downloadError.message) }
    finally { setBusy(false) }
  }

  async function openZoom(photo) {
    setBusy(true); setError('')
    try { setZoom({ photo, url: await originalUrl(photo) }) }
    catch (zoomError) { setError(zoomError.message) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (!zoom) return undefined
    const close = (event) => { if (event.key === 'Escape') setZoom(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [zoom])

  return <div className="portal-shell">
    <header className="portal-header"><Link className="brand student-brand" to="/estudiante" aria-label="Sisa Productions"><BrandLogo variant="header" /></Link><span className="header-status"><span className="status-dot" /> Galería privada</span><button className="outline-button" onClick={signOut}>Cerrar sesión</button></header>
    <main className="portal-main student-real-main download-gallery-page">
      <Link to="/estudiante" className="back-link">← Volver al portal</Link>
      <section className="download-gallery-heading"><div><p className="overline">NUEVA VERSIÓN · DESCARGAS</p><h1>Mis fotografías</h1><p className="welcome-copy">Amplía cada imagen para verla en detalle. Descárgalas individualmente o todas.</p></div><button className="gold-button" disabled={loading || busy || !photos.length} onClick={downloadAll}>{busy ? 'Preparando…' : 'Descargar todas'}</button></section>
      {error && <div className="editor-alert error-alert">{error}</div>}{progress && <div className="saved-message">{progress}</div>}
      {loading ? <div className="center-msg">Cargando tus fotos…</div> : !photos.length ? <section className="student-state-card"><h2>Aún no hay fotos disponibles</h2><p>El editor todavía no ha cargado tu galería. Intenta más tarde o comunícate con Sisa Productions.</p></section> : <div className="download-photo-grid">{photos.map((photo) => <article className="download-photo-card" key={photo.id}><button type="button" className="download-photo-preview" onClick={() => openZoom(photo)}><img src={photo.previewUrl} alt={`Foto ${photo.ordinal}`} /><span>Ampliar ⤢</span></button><div><b>Foto {String(photo.ordinal).padStart(2, '0')}</b><button className="outline-button" disabled={busy} onClick={() => downloadOne(photo)}>Descargar ↓</button></div></article>)}</div>}
    </main>
    {zoom && <div className="photo-lightbox" role="presentation" onClick={() => setZoom(null)}><section className="photo-lightbox-card" role="dialog" aria-modal="true" aria-label={`Foto ${zoom.photo.ordinal} ampliada`} onClick={(event) => event.stopPropagation()}><header><div><b>Foto {String(zoom.photo.ordinal).padStart(2, '0')}</b><small>Vista ampliada</small></div><button className="lightbox-close" onClick={() => setZoom(null)} aria-label="Cerrar">×</button></header><img src={zoom.url} alt={`Foto ${zoom.photo.ordinal} ampliada`} /><footer><span /><button className="gold-button" onClick={() => downloadOne(zoom.photo)}>Descargar foto</button></footer></section></div>}
  </div>
}
