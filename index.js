const { default: makeWASocket, DisconnectReason, useMultiFileAuthState } = require('@whiskeysockets/baileys')
const { Boom } = require('@hapi/boom')
const pino = require('pino')
const axios = require('axios')

const PREFIX = '.'
const BOT_NUMBER = '6285664181421' // GANTI INI PAKE NOMOR BOT LU, PAKE FORMAT 628xx TANPA +

const jokes = [
    "Kenapa ayam nyebrang jalan? Soalnya mau ke warteg sebelah",
    "Apa bedanya kamu sama kopi? Kalo kopi bikin melek, kamu bikin gemes",
    "Kenapa kulkas bunyinya ngung? Karena kalo bunyi dung, namanya pintu",
    "Hari ini gue belajar: jangan percaya sama sendal jepit, karena gampang ngilang",
]

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('./session')
    const sock = makeWASocket({
        logger: pino({ level: 'silent' }),
        auth: state,
        printQRInTerminal: true // QR bakal muncul di Railway log
    })

    // Pairing code kalo QR gak muncul
    if (!sock.authState.creds.registered) {
        const code = await sock.requestPairingCode(BOT_NUMBER)
        console.log('Pairing Code:', code)
    }

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update
        if (connection === 'close') {
            const shouldReconnect = (lastDisconnect.error as Boom)?.output?.statusCode!== DisconnectReason.loggedOut
            if (shouldReconnect) startBot()
        }
        console.log('Connection:', connection)
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const m = messages[0]
        if (!m.message || m.key.fromMe) return

        const from = m.key.remoteJid
        const body = m.message.conversation || m.message.extendedTextMessage?.text || ''
        const sender = m.key.participant || from

        if (!body.startsWith(PREFIX)) return

        const args = body.slice(PREFIX.length).trim().split(/ +/)
        const command = args.shift().toLowerCase()

        const groupMetadata = from.endsWith('@g.us')? await sock.groupMetadata(from) : null
        const isAdmin = groupMetadata? groupMetadata.participants.find(p => p.id === sender)?.admin : false
        const isBotAdmin = groupMetadata? groupMetadata.participants.find(p => p.id === sock.user.id)?.admin : false

        if (command === 'menu') {
            sock.sendMessage(from, { text: `*BOT MENU*\n\n*Admin:*\n${PREFIX}kick @tag\n${PREFIX}promote @tag\n${PREFIX}demote @tag\n${PREFIX}tagall\n*Fun:*\n${PREFIX}jokes\n${PREFIX}yt <link>\n${PREFIX}tt <link>` })
        }

        if (command === 'jokes') {
            const randomJoke = jokes[Math.floor(Math.random() * jokes.length)]
            sock.sendMessage(from, { text: randomJoke })
        }

        if (command === 'yt') {
            const url = args[0]
            if (!url) return sock.sendMessage(from, { text: 'Kasih link YT nya bro' })
            try {
                sock.sendMessage(from, { text: 'Lagi download, sabar...' })
                const res = await axios.get(`https://api.dlnuxt.me/download?url=${url}`)
                const dl = res.data.result
                await sock.sendMessage(from, { video: { url: dl.url }, caption: dl.title })
            } catch {
                sock.sendMessage(from, { text: 'Gagal download, link error kali' })
            }
        }

        if (command === 'tt') {
            const url = args[0]
            if (!url) return sock.sendMessage(from, { text: 'Kasih link TT nya bro' })
            try {
                sock.sendMessage(from, { text: 'Lagi download...' })
                const res = await axios.get(`https://api.tikmate.app/api/lookup?url=${url}`)
                const dl = res.data.video
                await sock.sendMessage(from, { video: { url: dl }, caption: 'Download by Bot' })
            } catch {
                sock.sendMessage(from, { text: 'Gagal download TT' })
            }
        }

        if (command === 'kick') {
            if (!groupMetadata) return sock.sendMessage(from, { text: 'Cuma buat grup' })
            if (!isAdmin) return sock.sendMessage(from, { text: 'Lu bukan admin' })
            if (!isBotAdmin) return sock.sendMessage(from, { text: 'Bot belum admin' })
            const users = m.message.extendedTextMessage?.contextInfo?.mentionedJid || []
            if (!users.length) return sock.sendMessage(from, { text: 'Tag orang yang mau di kick' })
            await sock.groupParticipantsUpdate(from, users, 'remove')
            sock.sendMessage(from, { text: 'Sudah di kick' })
        }

        if (command === 'promote') {
            if (!isAdmin) return sock.sendMessage(from, { text: 'Lu bukan admin' })
            if (!isBotAdmin) return sock.sendMessage(from, { text: 'Bot belum admin' })
            const users = m.message.extendedTextMessage?.contextInfo?.mentionedJid || []
            await sock.groupParticipantsUpdate(from, users, 'promote')
            sock.sendMessage(from, { text: 'Sudah di promote' })
        }

        if (command === 'demote') {
            if (!isAdmin) return sock.sendMessage(from, { text: 'Lu bukan admin' })
            if (!isBotAdmin) return sock.sendMessage(from, { text: 'Bot belum admin' })
            const users = m.message.extendedTextMessage?.contextInfo?.mentionedJid || []
            await sock.groupParticipantsUpdate(from, users, 'demote')
            sock.sendMessage(from, { text: 'Sudah di demote' })
        }

        if (command === 'tagall') {
            if (!groupMetadata) return
            const members = groupMetadata.participants.map(p => p.id)
            sock.sendMessage(from, { text: 'Tag all member', mentions: members })
        }
    })
}

startBot()