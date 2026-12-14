import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import BrandLogo from '../components/BrandLogo'

function extension(file) {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return null
  return ext === 'jpeg' ? 'jpg' : ext
}

async function makePreview(file) {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); image.close()
  const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('No se pudo generar la vista previa.')), 'image/webp', 0.84))
  return { blob, width: canvas.width, height: canvas.height }
}

export default function PhotoDownloadEditor() {
  const { signOut } = useAuth()
  const [students, setStudents] = useState([])
  const [counts, setCounts] = useState({})
  const [student, setStudent] = useState(null)
  const [photos, setPhotos] = useState([])
  const [files, setFiles] = useState([])
  const [course, setCourse] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    async function loadRoster() {
      const [studentResult, photoResult] = await Promise.all([
        supabase.from('estudiantes').select('id,nombre,grado,plan_id').in('plan_id', [1, 2]).order('nombre'),
        supabase.from('student_download_photos').select('student_id,id'),
      ])
      if (studentResult.error || photoResult.error) setError(studentResult.error?.message || photoResult.error?.message || 'No se pudo cargar la lista.')
      setStudents(studentResult.data || [])
      const nextCounts = {}
      for (const row of photoResult.data || []) nextCounts[row.student_id] = (nextCounts[row.student_id] || 0) + 1
      setCounts(nextCounts); setLoading(false)
    }
    loadRoster()
  }, [])

  async function selectStudent(item) {
    setStudent(item); setFiles([]); setError(''); setNotice(''); setPhotos([])
    const { data, error: queryError } = await supabase.from('student_download_photos')
      .select('id,student_id,ordinal,original_path,preview_path,width_px,height_px')
      .eq('student_id', item.id).order('ordinal', { ascending: true })
    if (queryError) { setError(queryError.message); return }
    if (!data?.length) return
    const { data: signed, error: signedError } = await supabase.storage.from('student-previews').createSignedUrls(data.map((photo) => photo.preview_path), 1800)
    if (signedError) setError(signedError.message)
    setPhotos(data.map((photo, index) => ({ ...photo, signedUrl: signed?.[index]?.signedUrl || '' })))
  }

  const courses = useMemo(() => [...new Set(students.map((person) => person.grado).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })), [students])
  const visibleStudents = useMemo(() => {
    const value = search.trim().toLocaleLowerCase('es')
    return students.filter((person) => (!course || person.grado === course) && (!value || person.nombre.toLocaleLowerCase('es').includes(value)))
  }, [students, course, search])

  async function savePhotos() {
    if (!student || files.length < 2 || files.length > 20) return
    setSaving(true); setError(''); setNotice('')
    try {
      const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }))
      for (let index = 0; index < ordered.length; index += 1) {
        const file = ordered[index], ext = extension(file)
        if (!ext || !file.type.startsWith('image/')) throw new Error(`${file.name}: usa JPG, PNG o WebP.`)
        if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name}: supera el máximo de 10 MB.`)
        const ordinal = index + 1
        const base = `downloads/${student.id}/${String(ordinal).padStart(2, '0')}`
        const originalPath = `${base}.${ext}`, previewPath = `${base}.webp`
        const preview = await makePreview(file)
        const [originalUpload, previewUpload] = await Promise.all([
          supabase.storage.from('student-originals').upload(originalPath, file, { upsert: true, contentType: file.type }),
          supabase.storage.from('student-previews').upload(previewPath, preview.blob, { upsert: true, contentType: 'image/webp' }),
        ])
        if (originalUpload.error) throw originalUpload.error
        if (previewUpload.error) throw previewUpload.error
        const { error: upsertError } = await supabase.from('student_download_photos').upsert({
          student_id: student.id, ordinal, original_path: originalPath, preview_path: previewPath,
          width_px: preview.width, height_px: preview.height,
        }, { onConflict: 'student_id,ordinal' })
        if (upsertError) throw upsertError
        const prior = photos.find((photo) => photo.ordinal === ordinal)
        if (prior && (prior.original_path !== originalPath || prior.preview_path !== previewPath)) {
          const cleanup = await Promise.all([
            prior.original_path !== originalPath ? supabase.storage.from('student-originals').remove([prior.original_path]) : Promise.resolve({ error: null }),
            prior.preview_path !== previewPath ? supabase.storage.from('student-previews').remove([prior.preview_path]) : Promise.resolve({ error: null }),
          ])
          if (cleanup.some((result) => result.error)) throw cleanup.find((result) => result.error).error
        }
      }

      const oldToRemove = photos.filter((photo) => photo.ordinal > ordered.length)
      if (oldToRemove.length) {
        const { error: deleteRowsError } = await supabase.from('student_download_photos').delete().in('id', oldToRemove.map((photo) => photo.id))
        if (deleteRowsError) throw deleteRowsError
        const [removeOriginals, removePreviews] = await Promise.all([
          supabase.storage.from('student-originals').remove(oldToRemove.map((photo) => photo.original_path)),
          supabase.storage.from('student-previews').remove(oldToRemove.map((photo) => photo.preview_path)),
        ])
        if (removeOriginals.error || removePreviews.error) throw removeOriginals.error || removePreviews.error
      }
      setFiles([])
      await selectStudent(student)
      setCounts((current) => ({ ...current, [student.id]: ordered.length }))
      setNotice(`Se guardaron ${ordered.length} fotos en la galería de descarga de ${student.nombre}.`)
    } catch (saveError) { setError(`No se completó la carga: ${saveError.message}`) }
    finally { setSaving(false) }
  }

  return <main className="editor-page">
    <header className="editor-topbar"><div><div className="editor-heading-brand"><BrandLogo variant="header" /><div><p className="overline">PORTAL INDEPENDIENTE</p><h1>Carga de descargas</h1><p>Fotos para consultar y descargar, independientes de la selección.</p></div></div><nav className="editor-mode-nav"><Link to="/editor/fotos">Carga selección de fotos</Link><Link className="active" to="/editor/descargas">Carga de descargas</Link></nav></div><div className="top-actions"><Link to="/" className="outline-button">Inicio</Link><button className="outline-button" onClick={signOut}>Salir</button></div></header>
    {error && <div className="editor-alert error-alert">{error}</div>}{notice && <div className="editor-alert success-alert">{notice}</div>}
    <div className="editor-layout"><aside className="editor-roster"><label>Filtrar por curso<select value={course} onChange={(event) => setCourse(event.target.value)}><option value="">Todos los cursos</option>{courses.map((item) => <option key={item}>{item}</option>)}</select></label><label>Buscar por nombre<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre del estudiante" /></label><p className="roster-count">{loading ? 'Cargando…' : `${visibleStudents.length} estudiantes`}</p><div className="roster-list">{visibleStudents.map((item) => <button key={item.id} className={`roster-item ${student?.id === item.id ? 'selected' : ''}`} onClick={() => selectStudent(item)}><b>{item.nombre}</b><span>{item.grado} · Plan {item.plan_id}</span><small className={`roster-photo-status ${(counts[item.id] || 0) ? 'complete' : ''}`}>{counts[item.id] || 0} fotos disponibles</small></button>)}</div></aside>
      <section className="editor-workspace">{!student ? <div className="editor-empty"><h2>Selecciona un estudiante</h2><p>Esta colección solo sirve para ver y descargar fotos; no interviene en la elección de carpeta o retablo.</p></div> : <><div className="selected-student"><div><span>{student.grado} · Plan {student.plan_id}</span><h2>{student.nombre}</h2></div><div className="measure-list"><span>Galería independiente</span><span>{photos.length} fotos disponibles</span></div></div><section className="upload-group"><div className="upload-group-heading"><div><h3>Fotos para descarga</h3><p>Selecciona entre 2 y 20 JPG, PNG o WebP; máximo 10 MB por foto. Se ordenan por nombre de archivo.</p></div><strong>{photos.length} guardadas</strong></div><div className="editor-thumbnails unified-thumbnails">{photos.map((photo) => <div className="editor-thumb" key={photo.id}>{photo.signedUrl ? <img src={photo.signedUrl} alt={`Foto ${photo.ordinal}`} /> : <span>{photo.ordinal}</span>}<small>Foto {String(photo.ordinal).padStart(2, '0')}</small></div>)}</div><label className="select-files">Seleccionar fotos para la galería<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} />{files.length > 0 && <small>{files.length} seleccionadas; al guardar se reemplaza la galería actual.</small>}</label></section><div className="editor-save-row"><p>La galería no tiene fecha de cierre ni afecta la selección anterior.</p><button className="gold-button" disabled={saving || files.length < 2 || files.length > 20} onClick={savePhotos}>{saving ? 'Subiendo fotos…' : `Guardar ${files.length || ''} fotos`}</button></div></>}</section></div>
  </main>
}
