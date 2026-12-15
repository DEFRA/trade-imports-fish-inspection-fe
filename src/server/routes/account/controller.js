export const accountController = {
  handler: (request, h) => {
    const { crn, name, organisationId, organisationName } =
      request.auth.credentials

    return h.view('account/index', {
      pageTitle: 'Account information',
      user: {
        crn,
        name,
        organisationId,
        organisationName
      }
    })
  }
}
