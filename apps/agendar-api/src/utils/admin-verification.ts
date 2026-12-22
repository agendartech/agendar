/**
 * A tabela `verifications` é compartilhada com os donos de loja. O prefixo
 * impede que um token de dono redefina a senha de um admin com o mesmo
 * e-mail (e vice-versa).
 */
const PREFIX = "admin:"

export function adminVerificationIdentifier(email: string) {
  return `${PREFIX}${email}`
}

export function emailFromAdminVerification(identifier: string) {
  return identifier.startsWith(PREFIX) ? identifier.slice(PREFIX.length) : null
}
