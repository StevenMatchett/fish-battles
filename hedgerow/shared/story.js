// "Upstream": what is said, and what can be read on the way. The server decides when (campaign.js), the browser shows it.
//
// In the winter of 1944 army engineers opened the weir at Haut-Merle to flood the valley against an advance. The village
// was reported empty. It was not: nobody had rung the bell. Months later the water is still coming down, and so are they.
// The watch from Saint-Merle walks up at night to shut the gates, talked through it by the lock keeper on the old field
// telephone. She never says where she is. What gives it away is meant to be noticed, not explained: the date she thinks it
// is, the water on the line, the villagers she keeps asking after, and the cabin at the end.
export const CAST = {
  odile: { name: 'Odile Carrel', role: 'lock keeper, on the field telephone' },
  roe: { name: 'Sergeant Roe', role: 'the watch' },
  tale: { name: '', role: 'whoever is telling this' },
};
const O = (text) => ({ who: 'odile', text }), R = (text) => ({ who: 'roe', text }), T = (text) => ({ who: 'tale', text });

// Every line here is also recorded (art/voice/make_voice.py): change the words and make the recordings again.
/** Each entry is played line by line. `stage.when`, or the name of a Drowned the first time one turns up. */
export const LINES = {
  'landing.start': [T('That winter they opened the weir, to stop an army. By morning the valley was a lake.'), T('They had been told that the village was empty.'), R('Lamps low. We go up to the weir, we shut it, we walk home.'), O('Hello? Is someone on the landing? Oh, thank heaven. This is Odile, at the lock. The winch for the bridge is by the big house.')],
  'landing.hold': [O('That chain is loud. They will hear it. Let them come to you, and stay by the winch.')],
  'landing.half': [O('Some of them run now. They never used to run.')],
  'landing.won': [O('The bridge is down. Go over to the school. The children were to wait there for the lorry.')],
  'school.near': [R('The lorry is still here. Tank full. Nobody ever got in.')],
  'school.hold': [O('The exchange is in the school. Plug it back in and I can hear the whole valley. Give it a minute to warm up.')],
  'school.half': [O('What day do you have? I have the ninth. It has been the ninth for a good while.')],
  'school.won': [O('There. I can hear the church now. Would you ring the bell? I was told someone would ring the bell.'), R('Churchyard gate is open. Move.')],
  'church.near': [R('Fresh graves by the wall. Then they stopped digging.')],
  'church.hold': [O('Pull, and keep pulling. Everyone knows what it means. It means get up the hill.')],
  'church.half': [O('Can you hear it from there? I can hear it. It is very late, isn\'t it.')],
  'church.won': [R('Every one of them just stood still and listened.'), O('That was all it needed. That was all it ever needed. Cross the stone bridge. The pumps are on the other side.')],
  'pumps.near': [O('The engineers slept in the pump house. They were kind. They said the village was empty. They had it in writing.')],
  'pumps.hold': [O('Start the big one. It will take the weight off the gates, and then a person could turn them by hand.')],
  'pumps.half': [O('My lamp has gone out again. Never mind me. It is only that everything is wet.')],
  'pumps.won': [O('Listen to it go! Now the weir. Three wheels. I would do it myself, but I cannot seem to get up the stairs.')],
  'weir.near': [R('That is her cabin. Look at the tide line on the wall. It is over the door.'), R('The telephone is off the hook. The wire was cut. ...Who have we been talking to?')],
  'weir.hold': [O('Is that you on the crest? I can hear boots.')],
  'weir.wheel2': [O('Two more. Please hurry, I think there are still people down there.')],
  'weir.keeper': [O('Leave it open. Leave it open. If you shut it then it happened.')],
  'weir.sink': [O('I did ask them. I asked them if everyone was out.')],
  'weir.last': [R('She is down. One wheel left. Turn it for her.')],
  'weir.won': [O('...It has stopped. I had forgotten what quiet was like.'), O('Is everyone out?'), R('Everyone\'s out, Odile.'), O('Then I will put down the telephone.')],
  retry: [O('No, no. Not you as well. Get up. You were at the gate, remember? Start again from the gate.')],
  creel: [R('That one with the basket. There are things moving in it. Use a grenade, or stand well back when it bursts.')],
  lamplighter: [O('You will see a lamp. Put it out first. The others do not mind being shot while it burns.')],
  dredger: [R('Mud, coming in! Do not stand in it. Keep moving.')],
  barge: [O('The big one was the ferryman. He carried everybody.')],
};

/** Papers left lying about: [x, y, z], who wrote it, and what it says. aloud: how that is read out, where it differs. */
export const NOTES = [
  { at: [39.6, 1.5, 22.9], title: 'Pinned to a post', text: 'NOTICE. By order, the upper valley will be put under water from 6 o\'clock on the 9th. All residents have been moved. Anyone found past this point is trespassing.', aloud: 'Notice. By order, the upper valley will be put under water, from six o\'clock on the ninth. All residents have been moved. Anyone found past this point is trespassing.' },
  { at: [33.4, 0.88, 13.9], title: 'On the table at the landing', text: 'Father has gone to ask at the lock if it is true. Nobody has come to tell us anything. We have put the good chairs upstairs, to be on the safe side.' },
  { at: [33, 0.88, -13.6], title: 'A school register, 9 February', text: 'Present: 23. Told them the lorry is late because of the snow. Told them to keep their coats on. Water in the yard at five. Moved up to the top floor and we are singing.', aloud: 'Present, twenty-three. Told them the lorry is late, because of the snow. Told them to keep their coats on. Water in the yard at five. Moved up to the top floor. And we are singing.' },
  { at: [-8.5, 1.03, -25.4], title: 'On the altar', text: 'The bell rope was locked away by the army so that nobody would ring it by mistake. I have asked for the key three times. They say there is nobody here for it to warn.' },
  { at: [2.8, 0.05, 11.2], title: 'Engineer\'s log', text: '17.40, village confirmed empty by telephone. 18.00, gates opened. 18.25, the lock keeper rang to say she could see lights in the school. 18.26, line dead. Entry struck out: "Go back and check."', aloud: 'Twenty to six. Village confirmed empty, by telephone. Six o\'clock. Gates opened. Twenty-five past six. The lock keeper rang, to say she could see lights in the school. Twenty-six minutes past. Line dead. And one entry, struck out. Go back and check.' },
  { at: [-37.4, 0.88, -27], title: 'The keeper\'s book', text: 'They will not answer now. I am going down with the lamp to try and shut one by hand. If anyone comes: it takes three turns, and somebody should ring the bell. O. Carrel', who: 'odile', aloud: 'They will not answer now. I am going down with the lamp, to try and shut one by hand. If anyone comes. It takes three turns. And somebody should ring the bell.' },
];
export const ENDING = {
  won: ['The gates are shut', 'By morning the river was a river again. In the mud below the weir they found forty-one people and a lamp, still lit.'],
  lost: ['The water keeps you', 'Down in Saint-Merle the telephone rings once, and nobody is awake to answer it.'],
};
