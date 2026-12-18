# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A private group of internet friends playing together remotely: everyone sits at their own desktop computer at home, talking on a voice call (e.g. Discord) while the game runs in the browser. Everyone has Spotify Premium. One player hosts a lobby, the others join through an invite link or lobby code.

## Product Purpose

Side Eye is an online party game: songs from the players' own Spotify libraries play on everyone's Spotify device, and each round the group guesses who has the song saved. It exists to give the friend group a fun, personal game night built from their real music taste. Success is a game night where the reveals spark conversation on the call ("you have THAT saved?").

## Positioning

The songs are not a generic quiz catalogue but the players' own libraries (liked songs, saved albums, own and collaborative playlists, top tracks), so every round is about the people in the call, not about music trivia.

## Operating Context

- Played on a voice call; the website carries the game state, the talking happens on the call.
- Desktop only. Phones are a bonus, not a requirement.
- Music plays through each player's own Spotify app/device (Spotify Connect), controlled by the website.
- Rounds: a song plays, everyone votes within a time limit (default 30 s), votes stay hidden until time is up, then a reveal shows who had the song and how everyone voted; the next round starts when everyone pressed Continue.

## Capabilities and Constraints

- Spotify login via PKCE in the browser; Spotify Development Mode apps allow only 5 users each, so there are several built-in apps plus a "use your own Spotify app" option and an access-request flow with an admin page (`?admin`).
- Song pool sources are toggled by the host: Liked Songs, saved albums, own and collaborative playlists (only tracks Spotify identifies as added by the player), top songs (4 weeks / 6 months / 1 year). Followed playlists are not readable through the Spotify API.
- Scoring: multi-select votes, +3 per correct person, −1 per wrong one (host-configurable), no vote = 0. Host picks number of rounds or target score.
- Players can disconnect and rejoin, join mid-game, and be kicked by the host. Leaving removes the player's score and songs from the lobby.
- Libraries only live in the lobby's memory while it runs.
- Website: Preact, Vite, Tailwind CSS + daisyUI, hosted on GitHub Pages. Lobby server: Cloudflare Worker + Durable Objects over WebSockets.

## Brand Commitments

- Name: "Side Eye".
- UI copy is English, sentence case, and minimal: the owner finds explanatory hint texts "AI-like" and wants as little copy as possible.
- Must state "Not affiliated with Spotify." and must not look like an official Spotify product.

## Evidence on Hand

No testimonials, user numbers or press. Album covers and profile pictures come from Spotify at runtime.

## Product Principles

1. The people are the content: surface who owns what, how everyone voted and how the group compares.
2. Stay out of the way of the voice call: state at a glance, few words, no reading required mid-round.
3. Everyone stays in sync: show who is still voting, loading or offline so nobody waits without knowing why.
4. Honest about Spotify's limits: say plainly what can't be read or played instead of hiding it.
