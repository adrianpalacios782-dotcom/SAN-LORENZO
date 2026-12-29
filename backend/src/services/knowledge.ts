import knowledge from '../data/knowledge.json' with { type: 'json' }

export function getRoomContext(spaceId: string): string {
  const room = (knowledge.rooms as Record<string, unknown>)[spaceId]
  if (!room) return `No existe una ficha para la sala ${spaceId}.`
  return JSON.stringify(room)
}

export function getGeneralContext(): string {
  return JSON.stringify({
    generalTopics: knowledge.generalTopics,
    roomsOverview: knowledge.roomsOverview,
  })
}

export function getKnowledgeRules(): string {
  return JSON.stringify({
    project: knowledge.project,
    language: knowledge.language,
    editorialRules: knowledge.editorialRules,
  })
}
