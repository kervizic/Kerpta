// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  buildDiscountPayload,
  buildNewProductPayload,
  buildProductListParams,
  buildPurchaseLinkPayload,
  buildVariantPayload,
  canSeeAccountCode,
  discountLabel,
  emptyDiscount,
  emptyNewProduct,
  emptyPurchaseLink,
  emptyVariant,
  htFromTTC,
  isDiscountValid,
  parseAmountInput,
  priceModeLabel,
  productIdFromPath,
  productTTC,
  purchaseSalePrice,
  type PurchaseLink,
  type QuantityDiscount,
} from './catalog'

describe('catalogue - liste', () => {
  it('test_parametres_de_liste_sans_filtre', () => {
    expect(buildProductListParams({ page: 1, search: '', archived: false })).toEqual({ page: 1 })
  })

  it('test_parametres_recherche_et_archives', () => {
    expect(buildProductListParams({ page: 3, search: '  peinture ', archived: true })).toEqual({
      page: 3,
      search: 'peinture',
      include_archived: true,
    })
  })

  it('test_lien_direct_vers_un_article', () => {
    expect(productIdFromPath('/app/catalogue/abc-123')).toBe('abc-123')
    expect(productIdFromPath('/app/catalogue')).toBeNull()
    expect(productIdFromPath('/app/catalogue/a/b')).toBeNull()
  })
})

describe('catalogue - prix', () => {
  it('test_prix_ttc_arrondi_comme_le_backend', () => {
    // 18,50 HT a 10 % -> 1,85 -> 20,35 ; decimaux de l'API en chaines
    expect(productTTC({ unit_price: '18.50', vat_rate: '10' })).toBe(20.35)
    // 0,35 HT a 10 % -> TVA 0,035 -> 0,04 (ROUND_HALF_UP)
    expect(productTTC({ unit_price: 0.35, vat_rate: 10 })).toBe(0.39)
    expect(productTTC({ unit_price: null, vat_rate: 20 })).toBeNull()
  })

  it('test_prix_ht_depuis_un_ttc_saisi', () => {
    expect(htFromTTC(120, '20')).toBe(100)
    expect(htFromTTC(20.35, 10)).toBe(18.5)
    expect(htFromTTC(10, 0)).toBe(10)
  })

  it('test_saisie_de_montant_avec_virgule', () => {
    expect(parseAmountInput('12,5')).toBe(12.5)
    expect(parseAmountInput(' 1 250,00 ')).toBe(1250)
    expect(parseAmountInput('')).toBeNull()
    expect(parseAmountInput('abc')).toBeUndefined()
  })

  it('test_libelle_du_mode_de_prix', () => {
    expect(priceModeLabel('fixed')).toBe('Fixe')
    expect(priceModeLabel('inherit')).toBe('Hérité')
    expect(priceModeLabel('coefficient', 'Marge BTP', '1.35')).toBe('Marge BTP ×1,35')
    expect(priceModeLabel('coefficient', null, 2)).toBe('Coef ×2')
  })

  it('test_prix_de_vente_d_un_lien_d_achat', () => {
    const base: PurchaseLink = {
      id: 'l1', product_id: 'p1', supplier_id: null, supplier_name: null, supplier_reference: null,
      purchase_price: '10.10', sale_price_mode: 'coefficient', fixed_sale_price: null,
      price_coefficient_id: 'c1', coefficient_name: 'Std', coefficient_value: '1.5', is_default: false,
    }
    expect(purchaseSalePrice(base)).toBe(15.15)
    expect(purchaseSalePrice({ ...base, coefficient_value: null })).toBeNull()
    expect(purchaseSalePrice({ ...base, sale_price_mode: 'fixed', fixed_sale_price: '42' })).toBe(42)
    expect(purchaseSalePrice({ ...base, sale_price_mode: 'fixed' })).toBeNull()
  })

  it('test_libelle_d_un_palier', () => {
    const d: QuantityDiscount = { id: 'd1', product_id: 'p1', client_id: null, client_name: null, min_quantity: '10.5', discount_percent: '7.5' }
    expect(discountLabel(d)).toBe('À partir de 10,5 : -7,5 %')
  })

  it('test_compte_comptable_reserve_au_proprietaire_et_au_comptable', () => {
    expect(canSeeAccountCode('owner')).toBe(true)
    expect(canSeeAccountCode('accountant')).toBe(true)
    expect(canSeeAccountCode('commercial')).toBe(false)
    expect(canSeeAccountCode(undefined)).toBe(false)
  })
})

describe('catalogue - charges utiles', () => {
  it('test_nouvel_article_champs_vides_omis', () => {
    expect(buildNewProductPayload({ ...emptyNewProduct(), name: ' Pose ' })).toEqual({
      name: 'Pose',
      reference: undefined,
      unit: undefined,
      unit_price: undefined,
      vat_rate: 20,
      sale_price_mode: 'fixed',
      is_in_catalog: true,
    })
  })

  it('test_nouvel_article_complet', () => {
    const p = buildNewProductPayload({ name: 'Pose', reference: 'P-1', unit: 'h', unitPrice: '45,50', vatRate: '5.5' })
    expect(p).toMatchObject({ reference: 'P-1', unit: 'h', unit_price: 45.5, vat_rate: 5.5 })
  })

  it('test_variante_prix_envoye_seulement_en_mode_fixe', () => {
    const f = { ...emptyVariant(), clientId: 'c1', unitPrice: '12' }
    expect(buildVariantPayload(f).unit_price).toBeUndefined()
    expect(buildVariantPayload({ ...f, priceMode: 'fixed' })).toEqual({
      client_id: 'c1',
      override_reference: undefined,
      override_name: undefined,
      price_mode: 'fixed',
      unit_price: 12,
    })
  })

  it('test_lien_d_achat_coefficient_ou_prix_fixe', () => {
    const f = { ...emptyPurchaseLink(), purchasePrice: '8', coefficientId: 'c1', fixedSalePrice: '20' }
    expect(buildPurchaseLinkPayload(f)).toEqual({
      supplier_reference: undefined,
      purchase_price: 8,
      sale_price_mode: 'coefficient',
      fixed_sale_price: undefined,
      price_coefficient_id: 'c1',
      is_default: false,
    })
    expect(buildPurchaseLinkPayload({ ...f, salePriceMode: 'fixed', isDefault: true })).toMatchObject({
      fixed_sale_price: 20,
      price_coefficient_id: undefined,
      is_default: true,
    })
  })

  it('test_palier_valide_et_client_facultatif', () => {
    expect(isDiscountValid(emptyDiscount())).toBe(false)
    expect(isDiscountValid({ minQuantity: '10', discountPercent: '0', clientId: '' })).toBe(false)
    expect(isDiscountValid({ minQuantity: '10', discountPercent: '101', clientId: '' })).toBe(false)
    expect(isDiscountValid({ minQuantity: '10', discountPercent: '5,5', clientId: '' })).toBe(true)
    expect(buildDiscountPayload({ minQuantity: '10', discountPercent: '5,5', clientId: '' })).toEqual({
      min_quantity: 10,
      discount_percent: 5.5,
      client_id: undefined,
    })
  })
})
