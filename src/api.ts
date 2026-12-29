import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { CONF } from './config'
export const ready = /^https?:\/\//.test(CONF.url) && !!CONF.key
export const sb = createClient(ready ? CONF.url : 'https://not-set.invalid', CONF.key || 'not-set')
const SAY: Record<string, string> = {
  contact_details: 'Keep links and contact details for after you match.',
  no_replies_left: "That's all your replies for today.",
  already_replied: 'You two already have a reply waiting.',
  scene_in_review: "Your own scene is still being checked. You can reply as soon as it's up.",
  too_many_today: 'You can post up to 6 scenes a day.',
  too_many_scenes: 'You have 12 scenes. Delete one to post another.',
  slow_down: 'Slow down a little and try again in a minute.',
  not_allowed: "That isn't available any more.",
  no_video: "The video didn't finish uploading. Try posting it again.",
  bad_dob: 'Check your date of birth.',
  bad_text: 'Replies can be up to 200 characters.',
  'Invalid login credentials': "That email and password don't match.",
  'User already registered': 'That email already has an account. Log in instead.',
  'Failed to fetch': "Can't connect. Check your internet and try again.",
}
export const say = (e: unknown) => {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
  return (
    Object.entries(SAY).find(([k]) => m.includes(k))?.[1] ??
    (/password/i.test(m) ? m : 'Something went wrong. Try again.')
  )
}
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

// Private videos open through links that expire after an hour.
const urls = new Map<string, { u: string; till: number }>()
const local = (p: string) => p.startsWith('./')
export async function sign(paths: string[]) {
  const need = [...new Set(paths)].filter(p => !local(p) && (urls.get(p)?.till ?? 0) < Date.now())
  if (!need.length) return
  const { data } = await sb.storage.from('scenes').createSignedUrls(need, 3600)
  data?.forEach(d => {
    if (d.signedUrl && d.path) urls.set(d.path, { u: d.signedUrl, till: Date.now() + 50 * 60e3 })
  })
}
/** undefined while loading, null when it can't be opened */
export function useUrl(path?: string | null) {
  const [u, setU] = useState<string | null | undefined>(() =>
    path && local(path) ? path : path ? urls.get(path)?.u : null,
  )
  useEffect(() => {
    let live = true
    if (!path || local(path)) {
      setU(path || null)
      return
    }
    setU(urls.get(path)?.u)
    sign([path]).then(() => live && setU(urls.get(path)?.u ?? null))
    return () => {
      live = false
    }
  }, [path])
  return u
}
export const forgetUrls = () => urls.clear()
export async function upload(path: string, b: Blob) {
  const { error } = await sb.storage.from('scenes').upload(path, b, { contentType: b.type.split(';')[0] })
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error('no_video')
}
export const removeFiles = (paths: string[]) => sb.storage.from('scenes').remove(paths)
