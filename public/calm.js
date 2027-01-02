// Hold still if the device asks for that, unless this person pressed "Turn animations on".
if (matchMedia('(prefers-reduced-motion: reduce)').matches && localStorage.motion !== 'on') document.documentElement.classList.add('calm');
