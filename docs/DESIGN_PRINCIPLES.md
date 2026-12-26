# FRC design principles and resources

**Every entry, human or AI, should be designed with these.** In your `DESIGN.md`, say how you applied them.

## Principles
1. **Strategy before mechanisms.** Read the manual, list every way to score, estimate seconds per cycle and points per cycle, then decide what the robot must do. Design to that list.
2. **Prioritize.** Sort requirements into *must / should / won't*. A robot that does two things very well usually beats one that does five badly.
3. **Keep it simple.** Each degree of freedom costs weight, motors, packaging space, code and failure modes.
4. **Drivetrain and intake come first.** A fast, reliable "touch it, own it" intake that is wide and tolerant of bad alignment is worth more than a fancy scorer.
5. **Minimize cycle time.** Score while moving if you can, avoid long turns, pick paths that dodge defense, and automate alignment.
6. **Keep the center of mass low and central.** It decides how hard you can accelerate.
7. **Stay inside the frame.** Protect mechanisms from contact; extend only when needed.
8. **Use COTS parts** (swerve modules, gearboxes, standard tube) and spend custom effort where it wins matches.
9. **Plan for the field.** Heights, gates, walls, shot blockers and climb zones are design constraints.
10. **Sense what you need.** Cameras must be able to see game pieces near the floor *and* AprilTags; a robot that is lost scores nothing.
11. **Autonomous is free points.** Plan exact paths, and have a fallback when a piece isn't there.
12. **Degrade gracefully.** Add timeouts and stuck recovery. Things get bumped.
13. **Iterate with data.** Measure with `npm run bench`, change one thing, measure again.

## Worked example of strategy math
Cycle points per second is the number to compare. If 4 ore take 9 s to collect and shoot for 8 points, that is 0.9 pts/s. A level 3 crate worth 6 points in a 9 s cycle is 0.67 pts/s, but 4 placed crates add +1 to every later ore, and level coverage earns a ranking point. Endgame points cost the cycles you give up to climb.

## Resources
**Learning design**
- FRCDesign.org, design fundamentals and handbook: https://www.frcdesign.org
- FIRST technical resources index: https://www.firstinspires.org/resources/library/frc/technical-resources
- NASA RAP Robotics Design Guide: https://robotics.nasa.gov/downloads/nasarap-rdc-v1.pdf
- Spectrum 3847 recommended reading: https://spectrum3847.org/recommendedreading/

**Calculators and software**
- ReCalc (gear ratios, flywheels, elevators, arms): https://www.reca.lc
- WPILib documentation (control, odometry, kinematics): https://docs.wpilib.org
- PathPlanner (autonomous paths): https://pathplanner.dev
- PhotonVision: https://docs.photonvision.org and Limelight: https://docs.limelightvision.io

**Community and examples**
- Chief Delphi (Open Alliance build threads, technical binders): https://www.chiefdelphi.com
- Team 254 documents and code: https://www.team254.com

**COTS vendors** (real part data)
- West Coast Products https://wcproducts.com · REV https://www.revrobotics.com · CTR Electronics https://store.ctr-electronics.com
- AndyMark https://www.andymark.com · Swerve Drive Specialties https://www.swervedrivespecialties.com · The Thrifty Bot https://www.thethriftybot.com

The simulator's motor and part numbers are **approximations** tuned for gameplay. Don't use them to build a real robot.
