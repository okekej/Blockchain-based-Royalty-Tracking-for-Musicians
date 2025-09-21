(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-SONG-NOT-FOUND u101)
(define-constant ERR-INVALID-AMOUNT u102)
(define-constant ERR-INVALID-SPLIT u103)
(define-constant ERR-NO-FUNDS u104)
(define-constant ERR-INVALID-RECIPIENT u105)
(define-constant ERR-DISTRIBUTION-LOCKED u106)
(define-constant ERR-INVALID-STREAM-COUNT u107)
(define-constant ERR-ESCROW-NOT-FOUND u108)
(define-constant ERR-SONG-REGISTRY u109)
(define-constant ERR-STREAM-TRACKER u110)
(define-constant ERR-ALREADY-DISTRIBUTED u111)

(define-data-var distribution-fee uint u100)
(define-data-var admin principal tx-sender)
(define-data-var lock-period uint u144)

(define-map distributions
  { song-hash: (buff 32) }
  { total-streams: uint, total-payout: uint, last-distribution: uint, distributed: bool })

(define-map payouts
  { song-hash: (buff 32), recipient: principal }
  { amount: uint, timestamp: uint })

(define-read-only (get-distribution (song-hash (buff 32)))
  (map-get? distributions { song-hash: song-hash }))

(define-read-only (get-payout (song-hash (buff 32)) (recipient principal))
  (map-get? payouts { song-hash: song-hash, recipient: recipient }))

(define-read-only (get-distribution-fee)
  (ok (var-get distribution-fee)))

(define-read-only (get-admin)
  (ok (var-get admin)))

(define-read-only (get-lock-period)
  (ok (var-get lock-period)))

(define-private (validate-amount (amount uint))
  (if (> amount u0)
      (ok true)
      (err ERR-INVALID-AMOUNT)))

(define-private (validate-split (split uint))
  (if (and (> split u0) (<= split u100))
      (ok true)
      (err ERR-INVALID-SPLIT)))

(define-private (validate-recipient (recipient principal))
  (if (not (is-eq recipient 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-INVALID-RECIPIENT)))

(define-private (validate-stream-count (count uint))
  (if (> count u0)
      (ok true)
      (err ERR-INVALID-STREAM-COUNT)))

(define-private (check-admin)
  (if (is-eq tx-sender (var-get admin))
      (ok true)
      (err ERR-NOT-AUTHORIZED)))

(define-public (set-distribution-fee (new-fee uint))
  (begin
    (try! (check-admin))
    (try! (validate-amount new-fee))
    (var-set distribution-fee new-fee)
    (ok true)))

(define-public (set-lock-period (new-period uint))
  (begin
    (try! (check-admin))
    (try! (validate-amount new-period))
    (var-set lock-period new-period)
    (ok true)))

(define-public (set-admin (new-admin principal))
  (begin
    (try! (check-admin))
    (try! (validate-recipient new-admin))
    (var-set admin new-admin)
    (ok true)))

(define-public (distribute-royalties (song-hash (buff 32)))
  (let
    (
      (song-details (unwrap! (contract-call? .song-registry get-song-details song-hash) (err ERR-SONG-REGISTRY)))
      (stream-count (unwrap! (contract-call? .stream-tracker get-stream-count song-hash) (err ERR-STREAM-TRACKER)))
      (escrow-balance (unwrap! (contract-call? .royalty-escrow get-balance song-hash) (err ERR-ESCROW-NOT-FOUND)))
      (distribution (default-to { total-streams: u0, total-payout: u0, last-distribution: u0, distributed: false } (get-distribution song-hash)))
      (royalty-per-stream (/ escrow-balance stream-count))
      (splits (get splits song-details))
    )
    (try! (validate-stream-count stream-count))
    (try! (validate-amount escrow-balance))
    (asserts! (not (get distributed distribution)) (err ERR-ALREADY-DISTRIBUTED))
    (asserts! (>= block-height (+ (get last-distribution distribution) (var-get lock-period))) (err ERR-DISTRIBUTION-LOCKED))
    (fold distribute-to-recipient splits { total-payout: u0, song-hash: song-hash, royalty-per-stream: royalty-per-stream })
    (map-set distributions { song-hash: song-hash }
      { total-streams: stream-count, total-payout: (+ (get total-payout distribution) escrow-balance), last-distribution: block-height, distributed: true })
    (try! (stx-transfer? (var-get distribution-fee) tx-sender (var-get admin)))
    (print { event: "royalties-distributed", song-hash: song-hash, total-payout: escrow-balance, streams: stream-count })
    (ok true)))

(define-private (distribute-to-recipient (split { recipient: principal, percentage: uint }) (ctx { total-payout: uint, song-hash: (buff 32), royalty-per-stream: uint }))
  (let
    (
      (recipient (get recipient split))
      (percentage (get percentage split))
      (amount (/ (* (get royalty-per-stream ctx) percentage) u100))
    )
    (try! (validate-recipient recipient))
    (try! (validate-split percentage))
    (try! (validate-amount amount))
    (try! (contract-call? .royalty-escrow transfer-to-recipient (get song-hash ctx) recipient amount))
    (map-set payouts { song-hash: (get song-hash ctx), recipient: recipient }
      { amount: amount, timestamp: block-height })
    { total-payout: (+ (get total-payout ctx) amount), song-hash: (get song-hash ctx), royalty-per-stream: (get royalty-per-stream ctx) }))

(define-public (reset-distribution (song-hash (buff 32)))
  (begin
    (try! (check-admin))
    (asserts! (is-some (get-distribution song-hash)) (err ERR-SONG-NOT-FOUND))
    (map-set distributions { song-hash: song-hash }
      { total-streams: u0, total-payout: u0, last-distribution: u0, distributed: false })
    (ok true)))