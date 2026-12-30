import type { ReviewQuestion } from './types.js';

// Each five-question unit stays in one setting. The ratings apply to each
// decision independently, so answering one never changes the next question.
const scales = {
  Appropriateness: ['A very appropriate thing to do', 'Appropriate, but not ideal',
    'Inappropriate, but not awful', 'A very inappropriate thing to do'],
  Importance: ['Very important', 'Important', 'Of minor importance', 'Not important at all'],
};

type Rating = [prompt: string, key: 'A' | 'B' | 'C' | 'D', rationale: string];
type Scenario = [slug: string, category: keyof typeof scales, context: string, ratings: [Rating, Rating, Rating, Rating, Rating]];

// Keep published slugs and item positions stable for saved attempts.
const scenarios: Scenario[] = [
  ['workshop', 'Appropriateness',
    'Asha is facilitating a workshop for first-year students. After a role play, Pat imitates another student’s stammer. Two people laugh. The student puts down their notes and stops contributing.', [
      ['Pause the discussion, explain why imitating someone’s speech is hurtful and redirect the feedback to the role play.', 'A', 'Asha can stop the behaviour immediately and show the group how to give specific, respectful feedback.'],
      ['Ask the student in front of everyone whether they found the imitation offensive.', 'C', 'Checking on the student is sensible, but a public question puts pressure on them to reassure the group. A private check would be kinder.'],
      ['Tell the group the student should get used to jokes before starting placement.', 'D', 'This endorses the ridicule and shifts responsibility onto the person affected. It could discourage others from taking part.'],
      ['Speak to Pat privately during the next break, without addressing the group in the meantime.', 'B', 'Private feedback gives Pat a chance to reflect. The delay leaves the rest of the group unsure whether further jokes are acceptable.'],
      ['Offer the student a quiet check-in at the break and ask what would make it easier to rejoin the activity.', 'A', 'The student can describe what they want in private, including whether they want to continue.'],
    ]],
  ['roster', 'Importance',
    'Joel organises volunteers for a weekend information desk. A volunteer asks to swap shifts at short notice. Each shift needs one person trained to operate the accessible check-in terminal. Joel is deciding whether to approve the swap.', [
      ['Whether a trained operator would still be present on both shifts.', 'A', 'Losing the only operator would prevent some visitors from checking in. Joel needs to check both shifts before agreeing.'],
      ['How much notice the rest of the team would have of the revised roster.', 'B', 'People need to know who will be on duty. Joel can manage a short notice period by confirming the change directly.'],
      ['Whether Joel and the person requesting the swap support the same football club.', 'D', 'A shared interest gives no information about coverage or the fairness of the request.'],
      ['Whether a printed copy of the roster will need a handwritten correction alongside the updated online version.', 'C', 'The printed sheet should be accurate, but making one correction is a small task once coverage is confirmed.'],
      ['Whether the replacement has personally agreed to take the shift.', 'A', 'A suggestion from the first volunteer is insufficient to establish that someone will actually attend.'],
    ]],
  ['draft', 'Appropriateness',
    'While preparing a group report, Niko recognises two paragraphs in the shared draft from a published article. The paragraphs have no quotation marks or citation. The deadline is tomorrow and Niko can see who added them.', [
      ['Accuse the contributor of deliberate plagiarism in the course discussion forum.', 'D', 'A public accusation could unfairly damage a classmate’s reputation before anyone has checked how the text got there.'],
      ['Contact the contributor privately with the source and agree how to correct the draft before submission.', 'A', 'This allows for an innocent drafting error and makes someone responsible for fixing the attribution in time.'],
      ['Remind the whole group to check citations without identifying the affected paragraphs.', 'B', 'A general reminder helps the group review its work, but the specific omission could still be missed.'],
      ['Replace a few words in each sentence so the group can leave out the source.', 'D', 'Minor wording changes conceal the origin of the work. The group still needs to acknowledge the source.'],
      ['Wait until the last hour before mentioning the passages, to see whether someone else spots them.', 'C', 'There is still a chance to fix the draft, but waiting needlessly reduces the time available to check and revise it.'],
    ]],
  ['photograph', 'Importance',
    'Rina is choosing a photograph for a public newsletter about a student mentoring event. The clearest photo shows several attendees at a table, with name badges and a whiteboard in the background. The organiser has other photos available.', [
      ['Whether each identifiable person agreed to public use of their image.', 'A', 'Someone may be happy to attend a private event without agreeing to appear in a public newsletter.'],
      ['Whether the photo was taken on the newest model of camera.', 'D', 'The camera model says nothing about permission or what the finished picture reveals.'],
      ['Whether the whiteboard contains contact details that can be read when the photo is enlarged.', 'A', 'An image that appears safe as a thumbnail may expose personal information at full size.'],
      ['Whether another suitable photo would show the activity clearly without identifying anyone.', 'B', 'A different photograph could meet the editorial aim with less exposure. Rina still needs to check the image she ultimately chooses.'],
      ['Whether the tablecloth matches the colours of the newsletter.', 'C', 'Visual consistency has some design value but little weight compared with the privacy of attendees.'],
    ]],
  ['handover', 'Appropriateness',
    'A student society runs a book loan desk. Near closing time, Minh discovers that three returned books have been shelved without being checked in. The system will send overdue notices overnight. The duty coordinator is still on site.', [
      ['Put a note in the handover folder for the morning team and leave the records unchanged.', 'C', 'The note would help the next shift, but the borrowers would still receive incorrect notices overnight.'],
      ['Show the coordinator the three books and check their return records together before leaving.', 'A', 'This gives the team a chance to correct the verified returns before the automated messages go out.'],
      ['Mark every outstanding book as returned to make sure nobody receives an incorrect message.', 'D', 'This would knowingly create false records for other loans and make outstanding books difficult to trace.'],
      ['Ask the coordinator to pause the notices for those three loans while the returns are checked in the morning.', 'B', 'A targeted pause would protect the borrowers, although the books and coordinator are both available for a check now.'],
      ['After correcting the records, suggest a separate tray for books awaiting check-in.', 'A', 'A clear physical distinction between processed and unprocessed returns addresses how the mix-up could recur.'],
    ]],
  ['access', 'Importance',
    'An outdoor orientation tour has been moved indoors because of rain. One attendee previously requested a step-free route. Sam has two rooms to choose from and needs to send directions before the group leaves the station.', [
      ['Whether the route from the station entrance to the room is step-free throughout.', 'A', 'An accessible room is of little use if a staircase prevents someone from reaching it.'],
      ['Whether the original guide prefers presenting in a room with a view.', 'C', 'The guide’s comfort has a small bearing on delivery, provided everyone can reach and use the space.'],
      ['Whether the attendee is a close friend of a committee member.', 'D', 'Personal connections should have no bearing on access to the event.'],
      ['Whether clear directions can reach the entire group before people set out.', 'B', 'Early directions reduce confusion and unnecessary travel. Sam could also station a guide at the meeting point if needed.'],
      ['Whether the lift on one proposed route is out of service today.', 'A', 'A lift closure may remove the only step-free route, even if the building normally provides access.'],
    ]],
  ['mentor', 'Appropriateness',
    'Leila, a peer mentor, is told privately that a new student has missed two tutorials because they feel isolated. The student asks Leila to help them return but says they do not want their personal situation discussed with classmates.', [
      ['Invite the student to meet outside the tutorial room so they can walk in together.', 'A', 'This directly addresses the difficulty of returning while leaving the student in control of what they share.'],
      ['Tell the tutorial group why the student has been away so everyone can be more welcoming.', 'D', 'Sharing the reason would breach the student’s explicit request and could make returning harder.'],
      ['Send the student a list of campus groups without exploring what is making it difficult to attend.', 'B', 'The list may offer useful connections, but it gives little help with the immediate obstacle of getting back to class.'],
      ['Tell the student that everyone feels lonely at first and change the subject.', 'C', 'Normalising an experience can be reassuring. Ending the conversation dismisses a specific request for help.'],
      ['Ask what support they would find useful and offer to help contact the student support team with their permission.', 'A', 'This explores the student’s priorities and offers practical help within a peer mentor’s role.'],
    ]],
  ['feedback', 'Importance',
    'A class representative is summarising anonymous feedback for a teaching meeting. Several students raise a concern about confusing assessment instructions. One detailed comment mentions a unique personal circumstance that would identify the writer.', [
      ['Whether the writer could be recognised from the example even after their name is removed.', 'A', 'The promise of anonymity applies to indirect identifiers as well as names. The representative needs to remove or generalise identifying details.'],
      ['Whether the same concern appears independently in several responses.', 'B', 'Repetition helps the representative describe the extent of the problem. A single well-supported concern can still warrant attention.'],
      ['Whether the writer normally achieves higher grades than the representative.', 'D', 'Relative grades have no bearing on confidentiality or the clarity of the instructions.'],
      ['Whether the summary uses the same font as the previous report.', 'C', 'A consistent format helps readers scan reports, but the wording and protection of identities matter much more.'],
      ['Whether the teaching team can understand the problem from a paraphrased example.', 'B', 'A clear paraphrase would let the team act on the concern while allowing the representative to leave out unique details.'],
    ]],
  ['queue', 'Appropriateness',
    'At a free careers fair, a visitor tells the student at reception, Evie, that they have waited 40 minutes despite booking a time. The queue is getting longer. Evie can check the bookings and call a second receptionist, but cannot offer refunds or priority appointments.', [
      ['Promise the visitor the very next appointment before checking the bookings.', 'C', 'The offer may sound reassuring but Evie lacks authority to offer priority and may have to withdraw the promise.'],
      ['Acknowledge the wait and call a colleague to cover the queue while checking the booking with the visitor.', 'A', 'This gives the visitor individual attention and keeps the desk staffed for everyone else.'],
      ['Read the full list of visitors’ names and phone numbers aloud so the visitor can listen for their booking.', 'D', 'This unnecessarily discloses contact details to everyone nearby. Evie can look up the relevant entry privately.'],
      ['Give the visitor the organiser’s contact details and explain how to request a review of the delay.', 'B', 'This provides a route for follow-up. Evie could also use the booking list to help with the current wait.'],
      ['Tell the visitor they must have booked the wrong day because the desk has been busy.', 'C', 'The queue gives no evidence about this booking. Blaming the visitor before checking is likely to increase their frustration.'],
    ]],
  ['conflict', 'Importance',
    'Noah sits on a small panel allocating travel bursaries. One applicant is Noah’s current housemate. The chair has a reserve panel member available and asks Noah to flag any potential conflicts before applications are read.', [
      ['Whether an independent observer could reasonably question the fairness of Noah marking this application.', 'A', 'A close ongoing relationship can undermine confidence in the process even if Noah intends to be fair.'],
      ['Whether Noah would prefer to finish the meeting early.', 'D', 'Convenience should have no weight in deciding whether to disclose the relationship.'],
      ['Whether the reserve member can join in time for the application to be assessed.', 'B', 'This affects how the chair can manage the conflict once it has been declared. It does not remove the need for disclosure.'],
      ['Whether the panel’s written procedure requires members who live with an applicant to withdraw.', 'A', 'The procedure directly governs whether Noah can take part in scoring this application.'],
      ['Whether the meeting agenda will need to be printed again if the order changes.', 'C', 'Reprinting could create a small administrative cost. It has little weight against a fair allocation process.'],
    ]],
  ['credit', 'Appropriateness',
    'Maya is presenting a team poster. A judge congratulates her on a diagram actually designed by a teammate, Luis, who could not attend. The award recognises individual contributions as well as the finished poster.', [
      ['Thank the judge and explain that Luis designed the diagram, then describe how the team used it.', 'A', 'The judge receives accurate information while Maya can still explain the work and her own contribution.'],
      ['Accept sole credit for the design because Luis is absent.', 'D', 'Claiming someone else’s work could influence the award and deprive Luis of recognition.'],
      ['Describe the diagram as a team effort without mentioning Luis’s particular role.', 'B', 'Acknowledging the group avoids taking sole credit, but the judge needs individual contributions to be clear.'],
      ['Wait until after the prizes are announced to tell the judge who drew the diagram.', 'C', 'The correction would eventually reach the judge, but by then a decision may have been made on incomplete information.'],
      ['Offer to show the judge the contributions list submitted with the poster.', 'A', 'The list lets the judge verify the roles of absent and present team members on the same basis.'],
    ]],
  ['late', 'Importance',
    'Tara is leading a team presentation in ten minutes. One speaker has just messaged to say their train has stopped between stations. The tutor can allow a remote contribution if the team asks before its time slot starts.', [
      ['Whether the missing speaker can establish a reliable audio connection from the train.', 'B', 'This determines how practical a remote contribution is. The team can also arrange for another member to present the material.'],
      ['Whether somebody can ask the tutor about remote participation before the deadline.', 'A', 'Once the slot begins the team loses this option. A prompt request keeps it open while others prepare a backup.'],
      ['Whether Tara travelled on the same train line last semester.', 'D', 'Tara’s past travel does not establish the current delay or the speaker’s ability to join.'],
      ['Whether another team member has access to the missing speaker’s slides and notes.', 'A', 'If the speaker cannot join, access to the material may determine whether the team can cover a required part of the presentation.'],
      ['Whether adding a remote speaker would change the running order printed on the handout.', 'C', 'A brief announcement can explain a change in order. A perfect match to the handout has limited bearing on participation.'],
    ]],
  ['interpreter', 'Appropriateness',
    'A visitor at a university service desk says they are struggling to follow a complicated accommodation form in English. Ben, a student volunteer, knows a few greetings in the visitor’s preferred language. A trained language support officer is available by phone.', [
      ['Offer to connect the visitor to the support officer and ask whether they would like a quieter place to talk.', 'A', 'This gives the visitor a choice, access to appropriate language support and space to discuss personal details privately.'],
      ['Complete the form on the visitor’s behalf using guesses about the answers they would probably give.', 'D', 'The form could contain false information affecting the visitor’s accommodation. Guessing also removes their control over the application.'],
      ['Point to the translated guidance leaflet and offer to go through the next steps in plain English.', 'B', 'The leaflet and simpler language may help. Given the complexity, offering the trained officer as well would be more reliable.'],
      ['Repeat the instructions more loudly while keeping the same technical vocabulary.', 'C', 'Changing volume does little to address a language barrier and could embarrass the visitor.'],
      ['Tell the visitor that Ben is fluent and translate the declaration using the few phrases he knows.', 'D', 'Misrepresenting his ability prevents the visitor from judging whether they can rely on the translation of an important declaration.'],
    ]],
  ['survey', 'Importance',
    'After a student wellbeing survey closes, a committee member asks to see the raw responses to help plan next term’s events. Participants were told that only the two survey organisers would see individual responses. Jo is one of those organisers.', [
      ['What participants were told about who could see their individual responses.', 'A', 'The stated restriction is directly relevant to what Jo can share. Committee membership alone does not expand it.'],
      ['Whether a summary of common themes would give the committee enough information to plan events.', 'B', 'A useful summary could meet the planning need while honouring the stated restriction on raw responses.'],
      ['Whether the request came from the committee member with the largest social media following.', 'D', 'Public popularity gives no additional entitlement to see responses.'],
      ['Whether a small subgroup could be identified from a proposed breakdown of the results.', 'A', 'Even a summary can expose an individual if it describes a sufficiently small or distinctive group.'],
      ['How long it will take to adjust the colours of a chart to match the event programme.', 'C', 'Presentation takes some planning, but a cosmetic change has little bearing on how the findings can be shared responsibly.'],
    ]],
];

export const judgementQuestions = scenarios.flatMap(([slug, category, context, ratings]) => {
  const groupId = 'judgement-v1-' + slug;
  const instruction = category === 'Appropriateness'
    ? 'How appropriate is the following action in this situation?'
    : 'How important is the following consideration in this situation?';
  return ratings.map(([prompt, correct, explanation], index): ReviewQuestion => ({
    id: groupId + '-' + index, groupId, section: 'SJT', category, renderer: 'sjt',
    stimulus: context + '\n\n' + instruction, prompt, correct, explanation,
    options: scales[category].map((text, i) => ({ id: 'ABCD'[i], text })),
  }));
});
