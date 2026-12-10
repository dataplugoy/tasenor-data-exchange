import { describe, expect, test } from 'vitest'
import { TasenorDriver } from '../../backend/src/driver/TasenorDriver'
import { Transaction } from '../../backend/src/types/API/Transaction'
import { Setup } from '../../backend/src/types/API/Setup'

const settings = { host: 'http://localhost', user: 'u', password: 'p', database: 'db' } as never
const project = { currency: 'EUR', language: 'en' } as never

const setup: Setup = {
  tickers: {
    'Global X Data Center REITs & Digital Infrastructure UCITS ETF USD Accumulating': 'V9N',
    'WisdomTree Artificial Intelligence UCITS ETF – USD Acc': 'WTI2',
    'WisdomTree Artificial Intelligence UCITS ETF': 'WTI2',
    CSPXl: 'CSPXI',
  }
}

function tx(lines: { account: string, asset?: string }[]): Transaction {
  return {
    time: '2026-05-22T12:00:00.000Z',
    lines: lines.map(l => ({ account: l.account, amount: 0, text: '', extras: l.asset ? { asset: l.asset, assetChange: 1 } : {} }))
  } as unknown as Transaction
}

function driverWithPosts(): { driver: TasenorDriver, posts: { url: string, data: unknown }[] } {
  const driver = new TasenorDriver(settings, project, setup)
  const posts: { url: string, data: unknown }[] = []
  Object.assign(driver, {
    POST: async (url: string, data: unknown) => { posts.push({ url, data }) },
  })
  return { driver, posts }
}

describe('Sending asset names to Tasenor', () => {

  test('names come from ticker answers looking like names, the first one for each ticker', () => {
    const driver = new TasenorDriver(settings, project, setup)
    expect(driver.assetNames()).toStrictEqual({
      V9N: 'Global X Data Center REITs & Digital Infrastructure UCITS ETF USD Accumulating',
      WTI2: 'WisdomTree Artificial Intelligence UCITS ETF – USD Acc',
    })
  })

  test('names of the assets of a transaction are sent once', async () => {
    const { driver, posts } = driverWithPosts()
    await driver.sendAssetNames(tx([{ account: 'STOCK_V9N', asset: 'V9N' }, { account: 'CURRENCY_EUR' }, { account: 'FEE' }]))
    await driver.sendAssetNames(tx([{ account: 'STOCK_V9N', asset: 'V9N' }, { account: 'STOCK_WTI2', asset: 'WTI2' }]))
    await driver.sendAssetNames(tx([{ account: 'STOCK_WTI2', asset: 'WTI2' }]))
    expect(posts).toStrictEqual([
      { url: '/db/db/asset', data: [{ type: 'stock', ticker: 'V9N', name: 'Global X Data Center REITs & Digital Infrastructure UCITS ETF USD Accumulating', source: 'TaDeX' }] },
      { url: '/db/db/asset', data: [{ type: 'stock', ticker: 'WTI2', name: 'WisdomTree Artificial Intelligence UCITS ETF – USD Acc', source: 'TaDeX' }] },
    ])
  })

  test('nothing is sent for assets without a known name', async () => {
    const { driver, posts } = driverWithPosts()
    await driver.sendAssetNames(tx([{ account: 'STOCK_CSPXI', asset: 'CSPXI' }, { account: 'CRYPTO_BTC', asset: 'BTC' }]))
    expect(posts).toStrictEqual([])
  })

  test('a failure to send names does not fail the delivery', async () => {
    const driver = new TasenorDriver(settings, project, setup)
    Object.assign(driver, {
      POST: async () => { throw new Error('Not found') },
    })
    await expect(driver.sendAssetNames(tx([{ account: 'STOCK_V9N', asset: 'V9N' }]))).resolves.toBeUndefined()
  })
})
