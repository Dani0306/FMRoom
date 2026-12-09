import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { getMyProfile, inviteMember, type CompanyRole } from './api.ts'

export const myProfileQuery = queryOptions({ queryKey: ['members', 'me'], queryFn: getMyProfile })

export function useMyProfile() {
  return useQuery(myProfileQuery)
}

export function useInviteMember() {
  return useMutation({
    mutationFn: ({ email, role }: { email: string; role: CompanyRole }) => inviteMember(email, role),
    // Run or fail now: an invitation paused offline and sent hours later would surprise everyone.
    networkMode: 'always',
  })
}
