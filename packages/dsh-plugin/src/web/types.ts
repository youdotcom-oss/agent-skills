/**
 * Wire types for the You.com Search (`POST /v1/search`) and Contents
 * (`POST /v1/contents`) endpoints. Types only — no runtime code. Field names
 * are snake_case because they reflect the literal wire shape.
 * @module @youdotcom-oss/dsh-plugin/web/types
 */

/**
 * One entry of `results.web[]` or `results.news[]` in a search response.
 * Field names are snake_case because they reflect the literal wire shape; the response is
 * parsed directly with no SDK deserialization layer in between.
 */
export interface YouDotComSearchResultEntry {
  url: string
  title?: string
  description?: string
  snippets?: string[]
  /** ISO-8601 publication/crawl timestamp, or a provider-specific string; absent when unknown. */
  page_age?: string
}

/**
 * One entry of `results.knowledge[]` in a search response. Only the fields the
 * mapping consumes are modeled — `title` and `as_of` are dropped because
 * `WebSearchResult` has no slot for them (`title` prefixes `description`, and
 * `as_of` is optional and typically restated in the prose).
 */
export interface YouDotComKnowledgeEntry {
  /** Kind of knowledge result; `answer` is the only value currently returned. */
  type: string
  /** Answer prose; present on `type: "answer"` entries. */
  description?: string
  /**
   * Display credits for the licensed data behind the result. These are credits
   * rather than citations — each names a provider and carries no URL — so they
   * cannot be `WebSearchSource` entries and are appended to `content` instead.
   */
  attribution?: readonly { name?: string }[]
}

/** You.com's search response envelope (`POST /v1/search`). */
export interface YouDotComSearchResponse {
  results?: {
    web?: YouDotComSearchResultEntry[]
    news?: YouDotComSearchResultEntry[]
    knowledge?: YouDotComKnowledgeEntry[]
  }
}

/**
 * One entry of You.com's contents response. The endpoint's wire response is
 * an array of these — one per requested URL, in request order — even for a
 * single-URL request.
 */
export interface YouDotComContentsResponse {
  url?: string
  title?: string
  html?: string | null
  markdown?: string | null
}
