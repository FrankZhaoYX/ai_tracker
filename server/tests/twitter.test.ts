import { afterEach, describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import { scrapeTwitter } from '../src/services/twitter.js'

const config = vi.hoisted(() => ({
  TWITTER_API_KEY: 'old',
  X_SEARCH_ORIGIN: '',
  X_SEARCH_KEY: '',
}))
vi.mock('../src/config/env.js', () => ({ env: config }))
vi.mock('axios', () => ({ default: { get: vi.fn(), isAxiosError: () => true } }))

describe('scheduled Twitter search', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    config.X_SEARCH_ORIGIN = ''
    config.X_SEARCH_KEY = ''
  })

  it('keeps the account filter and local limit with a separate search key', async () => {
    config.X_SEARCH_ORIGIN = 'https://read.example/'
    config.X_SEARCH_KEY = 'separate'
    const tweet = {
      text: 'A sufficiently long announcement for the AI news tracker',
      url: 'https://x.com/foo/status/123',
      likeCount: 1200, retweetCount: 600, viewCount: 6000,
      author: { followers: 15000, isBlueVerified: true },
    }
    vi.mocked(axios.get).mockResolvedValueOnce({
      data: { tweets: [{ ...tweet, author: {} }, tweet, tweet], has_next_page: true },
    })
    expect(await scrapeTwitter(1)).toEqual([expect.objectContaining({ rawScore: 3000 })])
    expect(axios.get).toHaveBeenCalledTimes(1)
    expect(axios.get).toHaveBeenCalledWith('https://read.example/twitter/tweet/advanced_search',
      expect.objectContaining({
        maxRedirects: 0,
        headers: { 'X-API-Key': 'separate' },
        params: expect.objectContaining({ queryType: 'Latest', query: expect.stringContaining('min_faves:1000') }),
      }))
  })

  it.each([
    ['https://read.example', ''],
    ['', 'separate'],
    ['http://read.example', 'separate'],
  ])('skips an invalid override without mixing keys (%s)', async (origin, key) => {
    config.X_SEARCH_ORIGIN = origin
    config.X_SEARCH_KEY = key
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(scrapeTwitter()).resolves.toEqual([])
    expect(axios.get).not.toHaveBeenCalled()
  })

  it('keeps a retired legacy source non-critical to the web scrape', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(axios.get).mockRejectedValueOnce({ response: { status: 410 } })
    await expect(scrapeTwitter()).resolves.toEqual([])
    expect(axios.get).toHaveBeenCalledWith('https://api.twitterapi.io/twitter/tweet/advanced_search',
      expect.objectContaining({ headers: { 'X-API-Key': 'old' } }))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('410'))
  })
})
