// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { EMPTY_FTP_FORM, connectionFor, ftpErrors, ftpPayload, setSftp } from './storage'

describe('stockage', () => {
  it('test_sftp_change_le_port', () => {
    expect(setSftp(EMPTY_FTP_FORM, true).port).toBe('22')
    expect(setSftp(setSftp(EMPTY_FTP_FORM, true), false).port).toBe('21')
  })

  it('test_champs_ftp_obligatoires', () => {
    expect(Object.keys(ftpErrors(EMPTY_FTP_FORM)).sort()).toEqual(['host', 'password', 'username'])
    expect(ftpErrors({ ...EMPTY_FTP_FORM, host: 'h', username: 'u', password: 'p' })).toEqual({})
  })

  it('test_charge_utile_ftp_identique', () => {
    const form = { ...EMPTY_FTP_FORM, host: 'ftp.exemple.fr', username: 'u', password: 'p' }
    expect(ftpPayload(form)).toEqual({ provider: 'ftp', host: 'ftp.exemple.fr', port: '21', username: 'u', password: 'p', path: '/', use_sftp: false })
  })

  it('test_connexion_par_service', () => {
    const list = [{ id: 'c1', provider: 'dropbox', label: 'Dropbox', connected_at: null }]
    expect(connectionFor(list, 'dropbox')?.id).toBe('c1')
    expect(connectionFor(list, 'ftp')).toBeNull()
  })
})
