import { buildProfile } from './build-profile.js'

const payload = {
  contactId: 'crn1',
  firstName: 'A',
  lastName: 'B',
  currentRelationshipId: 'rel1',
  relationships: ['other:sbi:Other', 'rel1:sbi:Org One'],
  roles: ['rel1:CompetentAuthority:3', 'rel1:Other:2', 'rel2:Nope:3']
}

describe('#buildProfile', () => {
  test('derives identity, organisation and scope', () => {
    expect(buildProfile(payload)).toMatchObject({
      crn: 'crn1',
      name: 'A B',
      organisationId: 'rel1',
      organisationName: 'Org One',
      scope: ['CompetentAuthority']
    })
  })

  test('has no scope or organisation name when none are active', () => {
    const profile = buildProfile({
      ...payload,
      relationships: [],
      roles: undefined
    })

    expect(profile.organisationName).toBeNull()
    expect(profile.scope).toEqual([])
  })

  test('matches the relationship id exactly, not by prefix', () => {
    const profile = buildProfile({
      ...payload,
      currentRelationshipId: 'rel1',
      relationships: ['rel10:sbi:Wrong Org', 'rel1:sbi:Right Org'],
      roles: ['rel10:Admin:3', 'rel1:CompetentAuthority:3']
    })

    expect(profile.organisationName).toBe('Right Org')
    expect(profile.scope).toEqual(['CompetentAuthority'])
  })

  test('ignores roles that are not complete', () => {
    const profile = buildProfile({
      ...payload,
      roles: ['rel1:CompetentAuthority:1', 'rel1:Viewer:3']
    })

    expect(profile.scope).toEqual(['Viewer'])
  })
})
