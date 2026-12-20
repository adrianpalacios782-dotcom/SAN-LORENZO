
import { useEffect, useRef, useState, type FormEvent } from 'react'

type Message = {
  role: 'user' | 'assistant'
  content: string
}

type GuideChatProps = {
  spaceId: string
  spaceName: string
}

type ChatResponse = {
  answer?: string
  message?: string
  error?: string
}

type RoomChatConfig = {
  greeting: string
  suggestions: string[]
}

const API_URL = (
  import.meta.env.VITE_GUIDE_API_URL || 'http://localhost:8787'
).replace(/\/$/, '')

// Mensajes y preguntas específicas para cada sala.
const roomChatConfig: Record<string, RoomChatConfig> = {
  'exterior-fachada': {
    greeting:
      '¡Hola! Bienvenido a Huella Chapaca. Estamos frente a la fachada de la Casa del Moto Méndez. ¿Qué te gustaría conocer sobre este espacio?',
    suggestions: [
      '¿Cómo está construida esta casona?',
      '¿Qué características tiene su balcón?',
      '¿Quién fue el Moto Méndez?',
    ],
  },

  'zaguan-recepcion': {
    greeting:
      '¡Qué gusto acompañarte! Nos encontramos en el zaguán de ingreso. Podemos conocer los elementos que forman parte de este espacio. ¿Qué te gustaría descubrir?',
    suggestions: [
      '¿Qué es un zaguán?',
      '¿Qué representa el retrato?',
      '¿Qué elementos podemos observar aquí?',
    ],
  },

  'galeria-reliquias': {
    greeting:
      '¡Bienvenido a la galería principal! Este espacio forma parte de nuestro recorrido por la casa. ¿Qué te gustaría conocer?',
    suggestions: [
      '¿Qué reliquias se conservan aquí?',
      '¿Qué objetos están documentados?',
      '¿Qué historia tiene esta galería?',
    ],
  },

  'dormitorio-historico': {
    greeting:
      'Ahora nos encontramos en el dormitorio histórico. Te acompaño a descubrir lo que se conoce sobre este ambiente. ¿Qué te gustaría preguntar?',
    suggestions: [
      '¿Qué se conoce de este dormitorio?',
      '¿Qué elementos están documentados?',
      '¿Se conoce quién utilizaba este ambiente?',
    ],
  },

  'balcon-mirador': {
    greeting:
      '¡Qué interesante espacio para explorar! Estamos en el balcón mirador. ¿Te gustaría conocer sus características o saber qué información histórica tenemos sobre él?',
    suggestions: [
      '¿Qué características tiene este balcón?',
      '¿Qué detalles arquitectónicos puedo observar?',
      '¿Se conoce su uso histórico?',
    ],
  },

  'patio-mural': {
    greeting:
      '¡Bienvenido al patio! Continuamos nuestro recorrido por Huella Chapaca. ¿Qué te gustaría conocer sobre este ambiente?',
    suggestions: [
      '¿Qué representa el mural?',
      '¿Quién realizó el mural?',
      '¿Qué elementos podemos observar?',
    ],
  },

  'jardin-pozo': {
    greeting:
      '¡Llegamos al jardín y al pozo! Estoy aquí para acompañarte y compartir la información disponible sobre este espacio. ¿Qué te gustaría saber?',
    suggestions: [
      '¿Qué se conoce sobre este pozo?',
      '¿Qué características tiene?',
      '¿Cuál era su uso histórico?',
    ],
  },
}

const defaultConfig: RoomChatConfig = {
  greeting:
    '¡Hola! Soy tu guía virtual de Huella Chapaca. Estoy aquí para acompañarte durante tu recorrido. ¿Qué te gustaría conocer?',
  suggestions: [
    '¿Quién fue el Moto Méndez?',
    'Cuéntame la historia de este lugar',
    '¿Qué puedo observar aquí?',
  ],
}

export default function GuideChat({ spaceId, spaceName }: GuideChatProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const roomConfig = roomChatConfig[spaceId] || defaultConfig

  // Reiniciar conversación cuando cambia la sala.
  useEffect(() => {
    setMessages([
      {
        role: 'assistant',
        content: roomConfig.greeting,
      },
    ])
    setQuestion('')
    setLoading(false)
  }, [spaceId, spaceName])

  // Desplazamiento automático al último mensaje.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    })
  }, [messages, loading])

  // Enfocar el campo al abrir.
  useEffect(() => {
    if (!isOpen) return

    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 200)

    return () => window.clearTimeout(timer)
  }, [isOpen])

  // Cerrar con Escape.
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const text = question.trim()

    if (!text || loading) return

    const previousMessages = messages.filter(
      (message) => message.content.trim().length > 0,
    )

    setMessages((current) => [
      ...current,
      { role: 'user', content: text },
    ])

    setQuestion('')
    setLoading(true)

    try {
      const response = await fetch(`${API_URL}/api/guide/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question: text,
          spaceId,
          history: previousMessages.slice(-8),
        }),
      })

      const data = (await response.json()) as ChatResponse

      if (!response.ok) {
        throw new Error(
          data.message ||
            data.error ||
            'No se pudo obtener una respuesta.',
        )
      }

      if (!data.answer) {
        throw new Error(
          'El servidor no devolvió una respuesta válida.',
        )
      }

      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: data.answer!,
        },
      ])
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'No se pudo conectar con la guía virtual.'

      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: `No pude responder en este momento. ${errorMessage} Comprueba que el servidor de la guía esté funcionando.`,
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  function sendSuggestion(suggestion: string) {
    setQuestion(suggestion)
    inputRef.current?.focus()
  }

  return (
    <div
      className="
        fixed
        inset-x-3
        bottom-3
        z-30
        flex
        flex-col
        items-end
        pointer-events-none
        sm:inset-x-auto
        sm:right-5
        sm:bottom-4
      "
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* PANEL DEL CHAT */}
      {isOpen && (
        <section
          aria-label="Chat con la guía virtual"
          aria-live="off"
          className="
            pointer-events-auto
            mb-3
            flex
            w-full
            max-w-[390px]
            h-[min(480px,calc(100dvh-12rem))]
            min-h-[240px]
            flex-col
            overflow-hidden
            rounded-[22px]
            border
            border-[#b99a62]/35
            bg-[#29251f]/90
            backdrop-blur-md
            text-white
            shadow-[0_20px_70px_rgba(0,0,0,0.5)]
            animate-in
            fade-in
            slide-in-from-bottom-3
            duration-300
            sm:mb-4
          "
        >
          {/* ENCABEZADO */}
          <header
            className="
              relative
              shrink-0
              overflow-hidden
              border-b
              border-[#b99a62]/25
              bg-gradient-to-br
              from-[#493b2d]/90
              to-[#29231d]/90
              backdrop-blur-md
              px-4
              py-3
              sm:px-5
              sm:py-3.5
            "
          >
            <div
              className="
                pointer-events-none
                absolute
                -right-10
                -top-12
                h-36
                w-36
                rounded-full
                bg-[#c6a46a]/10
                blur-2xl
              "
            />

            <div className="relative flex items-center gap-3">
              <div
                className="
                  flex
                  h-11
                  w-11
                  shrink-0
                  items-center
                  justify-center
                  rounded-full
                  border-2
                  border-[#c6a46a]/70
                  bg-gradient-to-br
                  from-[#a98750]
                  to-[#60492c]
                  text-sm
                  font-bold
                  tracking-wider
                  text-white
                  shadow-lg
                "
              >
                HC
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-[#f2e5c6]">
                  Guía virtual
                </h3>

                <p className="truncate text-xs text-[#e0c994]">
                  {spaceName}
                </p>

                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className="
                      h-2
                      w-2
                      rounded-full
                      bg-emerald-400
                      shadow-[0_0_8px_#34d399]
                    "
                  />

                  <span className="text-[10px] text-[#e8d3a5]">
                    Disponible para ayudarte
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="
                  flex
                  h-9
                  w-9
                  shrink-0
                  items-center
                  justify-center
                  rounded-full
                  text-2xl
                  text-white/60
                  transition
                  hover:bg-white/10
                  hover:text-white
                "
                aria-label="Cerrar chat"
              >
                ×
              </button>
            </div>
          </header>

          {/* ÁREA DE MENSAJES */}
          <div
            className="
              flex
              min-h-0
              flex-1
              flex-col
              gap-4
              overflow-x-hidden
              overflow-y-auto
              overscroll-contain
              bg-[#302a23]/85
              backdrop-blur-sm
              p-3
              sm:p-4
              [scrollbar-color:#806b47_transparent]
              [scrollbar-width:thin]
            "
            aria-label="Mensajes de la conversación"
            aria-live="polite"
          >
            <div className="flex shrink-0 justify-center">
              <span
                className="
                  rounded-full
                  border
                  border-[#c6a46a]/25
                  bg-[#c6a46a]/10
                  px-3
                  py-1
                  text-center
                  text-[9px]
                  font-medium
                  tracking-[1.5px]
                  text-[#e0c994]
                "
              >
                HUELLA CHAPACA · HISTORIA Y CULTURA
              </span>
            </div>

            {/* MENSAJES */}
            {messages.map((message, index) => (
              <div
                key={`${index}-${message.role}`}
                className={`
                  flex
                  shrink-0
                  items-end
                  gap-2
                  ${
                    message.role === 'user'
                      ? 'justify-end'
                      : 'justify-start'
                  }
                `}
              >
                {message.role === 'assistant' && (
                  <div
                    className="
                      mb-1
                      flex
                      h-7
                      w-7
                      shrink-0
                      items-center
                      justify-center
                      rounded-full
                      border
                      border-[#c6a46a]/40
                      bg-[#594735]/90
                      text-[9px]
                      font-bold
                      text-[#f0d9a9]
                    "
                  >
                    HC
                  </div>
                )}

                <div
                  className={`
                    max-w-[85%]
                    whitespace-pre-wrap
                    break-words
                    rounded-2xl
                    px-4
                    py-3
                    text-[13px]
                    leading-[1.7]
                    shadow-md
                    ${
                      message.role === 'user'
                        ? `
                          rounded-br-sm
                          border border-[#c39a5b]/30
                          bg-gradient-to-br
                          from-[#98703d]
                          to-[#76552f]
                          text-white
                        `
                        : `
                          rounded-bl-sm
                          border border-white/[0.06]
                          bg-[#494035]/90
                          text-[#f0eee6]
                        `
                    }
                  `}
                >
                  {message.content}
                </div>
              </div>
            ))}

            {/* INDICADOR DE CARGA */}
            {loading && (
              <div className="flex shrink-0 items-center gap-2">
                <div
                  className="
                    flex
                    h-7
                    w-7
                    items-center
                    justify-center
                    rounded-full
                    bg-[#594735]/90
                    text-[9px]
                    font-bold
                    text-[#f0d9a9]
                  "
                >
                  HC
                </div>

                <div className="flex items-center gap-1 rounded-2xl bg-[#494035]/90 px-4 py-3">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-[#d1b47e]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-[#d1b47e] [animation-delay:150ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-[#d1b47e] [animation-delay:300ms]" />
                </div>
              </div>
            )}

            {/* PREGUNTAS SUGERIDAS */}
            {!loading && messages.length === 1 && (
              <div className="mt-1 shrink-0">
                <p
                  className="
                    mb-2
                    text-[10px]
                    font-medium
                    uppercase
                    tracking-widest
                    text-[#d7b77c]
                  "
                >
                  Puedes preguntarme sobre
                </p>

                <div className="flex flex-col gap-2">
                  {roomConfig.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => sendSuggestion(suggestion)}
                      className="
                        rounded-xl
                        border
                        border-[#b99a62]/25
                        bg-[#494035]/80
                        px-3
                        py-3
                        text-left
                        text-xs
                        text-[#e8dcc3]
                        transition
                        hover:border-[#c6a46a]/60
                        hover:bg-[#594a38]/90
                        active:scale-[0.98]
                      "
                    >
                      <span className="mr-2 text-[#d7b77c]">
                        ✧
                      </span>
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              ref={messagesEndRef}
              className="h-px shrink-0"
            />
          </div>

          {/* FORMULARIO */}
          <footer
            className="
              shrink-0
              border-t
              border-[#c6a46a]/25
              bg-[#29231e]/90
              backdrop-blur-md
              p-3
              sm:p-4
            "
          >
            <form
              onSubmit={handleSubmit}
              className="flex min-w-0 items-center gap-2"
            >
              <div
                className="
                  flex
                  min-w-0
                  flex-1
                  items-center
                  rounded-xl
                  border
                  border-white/10
                  bg-[#494037]/80
                  px-3
                  transition
                  focus-within:border-[#c6a46a]/70
                "
              >
                <input
                  ref={inputRef}
                  value={question}
                  onChange={(event) =>
                    setQuestion(event.target.value)
                  }
                  placeholder="Escribe tu pregunta..."
                  maxLength={1200}
                  disabled={loading}
                  className="
                    min-w-0
                    w-full
                    bg-transparent
                    py-3
                    text-base
                    text-white
                    outline-none
                    placeholder:text-sm
                    placeholder:text-white/50
                    disabled:opacity-50
                  "
                  aria-label="Escribe tu pregunta"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="
                  flex
                  h-11
                  shrink-0
                  items-center
                  justify-center
                  gap-1.5
                  rounded-xl
                  bg-gradient-to-br
                  from-[#b48b4d]
                  to-[#86602f]
                  px-3
                  sm:px-4
                  text-xs
                  font-semibold
                  text-white
                  shadow-lg
                  transition
                  hover:brightness-110
                  active:scale-95
                  disabled:cursor-not-allowed
                  disabled:opacity-40
                "
              >
                Enviar
                <span aria-hidden="true">➤</span>
              </button>
            </form>

            <p
              className="
                mt-2
                text-center
                text-[9px]
                tracking-wide
                text-white/45
              "
            >
              SAN LORENZO TE CONQUISTA · HUELLA CHAPACA
            </p>
          </footer>
        </section>
      )}

      {/* BOTÓN FLOTANTE */}
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="
          pointer-events-auto
          flex
          shrink-0
          items-center
          gap-3
          rounded-full
          border
          border-[#c6a46a]/40
          bg-gradient-to-r
          from-[#493b2d]/95
          to-[#29231d]/95
          backdrop-blur-md
          px-4
          py-3
          sm:px-5
          sm:py-3.5
          text-sm
          font-semibold
          text-[#f4e8cf]
          shadow-[0_8px_30px_rgba(0,0,0,0.35)]
          transition
          duration-300
          hover:-translate-y-1
          hover:border-[#d4b477]
          hover:shadow-xl
          active:scale-95
        "
        aria-expanded={isOpen}
        aria-label={
          isOpen
            ? 'Cerrar guía virtual'
            : 'Consultar a la guía'
        }
      >
        <span
          className="
            flex
            h-7
            w-7
            items-center
            justify-center
            rounded-full
            bg-[#c6a46a]/20
            text-[#e6c98f]
          "
        >
          {isOpen ? '×' : '✧'}
        </span>

        {isOpen ? 'Cerrar guía' : 'Consultar a la guía'}
      </button>
    </div>
  )
}
